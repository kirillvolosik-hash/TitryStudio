// Файлы шрифтов из remotion/assets импортируются как ссылка на файл (умеют и Vite, и сборка рендера)
declare module "*.ttf" {
  const url: string;
  export default url;
}
declare module "*.woff2" {
  const url: string;
  export default url;
}
declare module "*.webp" {
  const src: string;
  export default src;
}
