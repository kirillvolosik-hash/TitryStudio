// Загрузки из интернета. В приложении — сначала через сеть Electron (как браузер Chrome: системный
// прокси, VPN, сертификаты Windows), если не вышло — встроенным fetch. При разработке — сразу fetch.
let netFetch = null;
if (process.versions.electron) {
  try {
    const { net } = await import("electron");
    if (net?.fetch) netFetch = (url, opts) => net.fetch(url, opts);
  } catch {
    /* нет модуля — обычный fetch */
  }
}
export const httpFetch = async (url, opts) => {
  if (!netFetch) return fetch(url, opts);
  try {
    return await netFetch(url, opts);
  } catch (e) {
    if (opts?.signal?.aborted) throw e;
    try {
      return await fetch(url, opts);
    } catch {
      throw e; // показываем ошибку сети Electron — она понятнее
    }
  }
};
