// Какая это сборка. В этом репозитории — отдельное приложение «Титры» для друзей:
// только стиль «Титры», без танцев, помощника и вещей, которым нужен Claude или Мак Кирилла.
// (В студии Кирилла, ~/VideoEditor, тот же файл с TITRY_APP = false.)
export const TITRY_APP = true;
// подстили, которым нужен вход в Claude (перевод строк), — в приложении их нет
export const APP_HIDDEN_SUBS = ["objects"];

// Клавиша «ножниц» на дорожке: на Маке — ⌥ Option, на Windows — Alt
export const ALT_KEY = typeof navigator !== "undefined" && /Mac/i.test(navigator.platform) ? "⌥ Option" : "Alt";
