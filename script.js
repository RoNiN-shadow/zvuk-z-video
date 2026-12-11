import { FFmpeg } from 'https://cdn.jsdelivr.net/npm/@ffmpeg/ffmpeg@0.12.15/dist/esm/index.js';

const ffmpeg = new FFmpeg();

async function toBlobURL(url, mimeType) {
  const resp = await fetch(url);
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status} під час завантаження ${url}`);
  }
  const buf = await resp.arrayBuffer();
  return URL.createObjectURL(new Blob([buf], { type: mimeType }));
}

async function fetchFile(file) {
  if (file instanceof Blob) {
    return new Uint8Array(await file.arrayBuffer());
  }
  const resp = await fetch(file);
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status} під час читання файлу`);
  }
  return new Uint8Array(await resp.arrayBuffer());
}

const convertBtn = document.getElementById('convertBtn');
const uploader = document.getElementById('uploader');
const logDiv = document.getElementById('log');
const resultDiv = document.getElementById('result');

function addLog(msg) {
  logDiv.innerHTML += msg + '<br>';
  logDiv.scrollTop = logDiv.scrollHeight;
}

// Показ/приховування технічного логу
document.getElementById('logToggle').addEventListener('click', () => {
  logDiv.classList.toggle('hidden');
});

// Перемикання вкладок (Один файл / Пакетна обробка)
document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const mode = btn.dataset.mode;
    document.getElementById('singleMode').classList.toggle('hidden', mode !== 'single');
    document.getElementById('batchMode').classList.toggle('hidden', mode !== 'batch');
    
    document.getElementById('tabSingle').classList.toggle('active', mode === 'single');
    document.getElementById('tabBatch').classList.toggle('active', mode === 'batch');
  });
});

// Логіка заглушки для пакетної обробки
const batchUploader = document.getElementById('batchUploader');
const batchBtn = document.getElementById('batchBtn');

batchUploader.addEventListener('change', () => {
  const count = batchUploader.files.length;
  if (count > 0) {
    batchBtn.textContent = `Конвертувати ${count} файл(ів) у ZIP`;
  }
});

batchBtn.addEventListener('click', () => {
  document.getElementById('stubBox').classList.remove('hidden');
});

document.getElementById('waitlistForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  const submitBtn = document.getElementById('waitlistSubmit');
  const successMsg = document.getElementById('waitlistSuccess');
  const errorMsg = document.getElementById('waitlistError');

  successMsg.classList.add('hidden');
  errorMsg.classList.add('hidden');
  submitBtn.disabled = true;
  const originalText = submitBtn.textContent;
  submitBtn.textContent = 'Надсилання...';

  try {
    const response = await fetch('https://api.web3forms.com/submit', {
      method: 'POST',
      headers: { Accept: 'application/json' },
      body: new FormData(form),
    });
    const result = await response.json();

    if (response.ok && result.success) {
      successMsg.classList.remove('hidden');
      form.reset();
    } else {
      throw new Error(result.message || 'Помилка сервісу Web3Forms');
    }
  } catch (err) {
    console.error('Web3Forms error:', err);
    errorMsg.classList.remove('hidden');
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = originalText;
  }
});

// Завантаження FFmpeg WASM (однопотокове ядро)
async function loadFFmpeg() {
  try {
    const ffmpegBaseURL = 'https://cdn.jsdelivr.net/npm/@ffmpeg/ffmpeg@0.12.15/dist/esm';
    const coreBaseURL = 'https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/esm';
    ffmpeg.on('log', ({ message }) => addLog(message));

    const classWorkerURL = URL.createObjectURL(
      new Blob([`import "${ffmpegBaseURL}/worker.js";`], { type: 'text/javascript' })
    );

    await ffmpeg.load({
      classWorkerURL,
      coreURL: await toBlobURL(`${coreBaseURL}/ffmpeg-core.js`, 'text/javascript'),
      wasmURL: await toBlobURL(`${coreBaseURL}/ffmpeg-core.wasm`, 'application/wasm'),
    });

    convertBtn.disabled = false;
    convertBtn.textContent = 'Витягнути MP3';
    addLog('FFmpeg успішно завантажено.');
  } catch (err) {
    console.error('FFmpeg init error:', err);
    addLog('Помилка завантаження FFmpeg: ' + (err?.message || err));
    logDiv.classList.remove('hidden');
    convertBtn.textContent = 'Помилка ініціалізації';
  }
}

loadFFmpeg();

// Конвертація одного файлу
convertBtn.addEventListener('click', async () => {
  const file = uploader.files[0];
  if (!file) return alert('Будь ласка, оберіть відео або аудіо файл.');

  if (file.size > 1.5 * 1024 * 1024 * 1024) {
    if (!confirm('Файл більший за 1.5 ГБ. Обробка в браузері може зайняти багато пам’яті. Продовжити?')) return;
  }

  convertBtn.disabled = true;
  convertBtn.textContent = 'Обробка триває...';
  resultDiv.innerHTML = '';

  const ext = file.name.split('.').pop();
  const inputName = `input.${ext}`;
  const outputName = 'output.mp3';

  try {
    await ffmpeg.writeFile(inputName, await fetchFile(file));
    await ffmpeg.exec(['-i', inputName, '-vn', '-ab', '192k', outputName]);
    const data = await ffmpeg.readFile(outputName);

    const blob = new Blob([data.buffer], { type: 'audio/mp3' });
    const url = URL.createObjectURL(blob);
    const cleanName = file.name.replace(/\.[^/.]+$/, "");

    resultDiv.innerHTML = `<a href="${url}" download="${cleanName}.mp3" class="download-link">⬇️ Завантажити ${cleanName}.mp3</a>`;

    await ffmpeg.deleteFile(inputName);
    await ffmpeg.deleteFile(outputName);
  } catch (err) {
    addLog('Помилка конвертації: ' + err.message);
    alert('Виникла помилка під час обробки файлу. Перевірте технічний лог.');
  } finally {
    convertBtn.disabled = false;
    convertBtn.textContent = 'Витягнути MP3';
  }
});
