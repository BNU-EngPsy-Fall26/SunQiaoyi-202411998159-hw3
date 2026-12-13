// 公开配置。下载密钥、API key 和登录凭据不得写入此文件。
window.CONFIG = Object.freeze({
  LAB: 'https://attention-lab-production.up.railway.app',
  PROJECT: 'JTJSAP',
  VERSION: 'dev',
  TEMPERATURE: 0.3,
  MAX_TOKENS: 1200,
  KEEP_TURNS: 6,
  REQUEST_TIMEOUT_MS: 90000,
  MIN_REQUEST_GAP_MS: 3800,
});
