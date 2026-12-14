/**
 * Page translators (Readomi, browser translation) walk every element they find.
 * Extension UI is already localized, so opt it out of translation.
 */
export function untranslatable<T extends Element>(element: T): T {
  element.classList.add('notranslate');
  element.setAttribute('translate', 'no');
  return element;
}
