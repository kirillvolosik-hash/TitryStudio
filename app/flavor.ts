// Какая это сборка. В этом репозитории — отдельное приложение «Титры» для друзей:
// только стиль «Титры», без танцев, помощника и вещей, которым нужен Claude или Мак Кирилла.
// (В студии Кирилла, ~/VideoEditor, тот же файл с TITRY_APP = false.)
export const TITRY_APP = true;
// подстили, которым нужен вход в Claude (перевод строк), — в приложении их нет
export const APP_HIDDEN_SUBS = ["objects"];

// Клавиша «ножниц» на дорожке: на Маке — ⌥ Option, на Windows — Alt
export const ALT_KEY = typeof navigator !== "undefined" && /Mac/i.test(navigator.platform) ? "⌥ Option" : "Alt";

// Сайт на сервере (заходят с телефонов) — main.tsx выставляет до показа окна
export const env = { web: false };
// Палец вместо мыши (айфон, айпад): Alt/Shift-клики заменяются кнопками на дорожке
export const TOUCH = typeof window !== "undefined" && !!window.matchMedia?.("(pointer: coarse)").matches;
// Палец ещё на экране, а под ним уже открылась панель: когда его отпустят, браузер «нажмёт»
// то, что оказалось под пальцем. Глотаем это одно нажатие.
export const eatNextClick = () => {
  const eat = (e: Event) => {
    e.preventDefault();
    e.stopPropagation();
  };
  window.addEventListener("click", eat, { capture: true, once: true });
  window.setTimeout(() => window.removeEventListener("click", eat, { capture: true }), 1500);
};
