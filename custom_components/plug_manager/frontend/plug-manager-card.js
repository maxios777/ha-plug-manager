/*
 * Plug Manager card for Home Assistant
 * https://github.com/maxios777/ha-plug-manager  (MIT License)
 *
 * Plain JavaScript, no build step. Needs the "Plug Manager" integration,
 * which serves this file and stores all settings.
 */
import { CARD_TAG, CARD_VERSION, EDITOR_TAG } from "./modules/const.js";
import { I18N, getEntitySuggestion, langCode, loadLang } from "./modules/ui.js";
import { PlugManagerCard } from "./modules/card.js";
import { PlugManagerCardEditor } from "./modules/editor.js";

// Both may already exist when the file is loaded twice (dashboard resource and integration).
if (!customElements.get(CARD_TAG)) {
  customElements.define(EDITOR_TAG, PlugManagerCardEditor);

  customElements.define(CARD_TAG, PlugManagerCard);
  // The card picker shows the description, so it is added once the texts are loaded.
  const registerCard = () => {
    const lang = langCode(document.documentElement.lang);
    const text = (I18N[lang] && I18N[lang].card_description) || (I18N.en && I18N.en.card_description) || "";
    window.customCards = window.customCards || [];
    window.customCards.push({
      type: CARD_TAG,
      name: "Plug Manager",
      description: text,
      preview: true,
      documentationURL: "https://github.com/maxios777/ha-plug-manager",
      getEntitySuggestion,
    });
  };
  Promise.all([loadLang("en"), loadLang(document.documentElement.lang)]).then(registerCard, registerCard);
  console.info(`%c PLUG-MANAGER-CARD %c ${CARD_VERSION} `, "color:#fff;background:#1f5fd1;font-weight:700", "color:#1f5fd1");
}
