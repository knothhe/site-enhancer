import { installXCopyMenu } from '../utils/x-menu';
import { installXViews } from '../utils/x-views';
import {
  xCopyFormatSetting, xScreenshotRoundedSetting, xScreenshotTranslationSetting, xShowViewsSetting,
  type XCopyFormat,
} from '../utils/x-settings';

export default defineContentScript({
  matches: ['*://*.x.com/*', '*://*.twitter.com/*'],
  allFrames: true,
  main(ctx) {
    if (window.top !== window && window.name !== 'site-enhancer-x-detail') return;
    let copyFormat: XCopyFormat = 'default';
    void xCopyFormatSetting.get().then(value => { if (ctx.isValid) copyFormat = value; });
    let rounded = false;
    void xScreenshotRoundedSetting.get().then(value => { if (ctx.isValid) rounded = value; });
    const stopRounded = xScreenshotRoundedSetting.watch(value => { rounded = value; });
    let keepTranslation = false;
    void xScreenshotTranslationSetting.get().then(value => { if (ctx.isValid) keepTranslation = value; });
    const stopTranslation = xScreenshotTranslationSetting.watch(value => { keepTranslation = value; });
    const stopWatch = xCopyFormatSetting.watch(value => { copyFormat = value; });
    const views = installXViews();
    void xShowViewsSetting.get().then(value => { if (ctx.isValid) views.setEnabled(value); });
    const stopViewsWatch = xShowViewsSetting.watch(value => { views.setEnabled(value); });
    ctx.onInvalidated(() => {
      if (!browser.runtime.id) return;
      stopWatch();
      stopRounded();
      stopTranslation();
      stopViewsWatch();
    });
    ctx.onInvalidated(() => views.remove());
    ctx.onInvalidated(installXCopyMenu({
      getCopyFormat: () => copyFormat,
      getKeepTranslation: () => keepTranslation,
      setKeepTranslation: value => { keepTranslation = value; void xScreenshotTranslationSetting.set(value); },
      getRounded: () => rounded,
      setRounded: value => { rounded = value; void xScreenshotRoundedSetting.set(value); },
    }));
  },
});
