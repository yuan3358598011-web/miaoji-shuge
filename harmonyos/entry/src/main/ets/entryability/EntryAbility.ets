import { AbilityConstant, UIAbility, Want } from '@kit.AbilityKit';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { window } from '@kit.ArkUI';

const DOMAIN = 0x0000;

export default class EntryAbility extends UIAbility {
  onCreate(want: Want, launchParam: AbilityConstant.LaunchParam): void {
    hilog.info(DOMAIN, 'EntryAbility', 'onCreate');
  }

  onDestroy(): void {
    hilog.info(DOMAIN, 'EntryAbility', 'onDestroy');
  }

  onWindowStageCreate(windowStage: window.WindowStage): void {
    hilog.info(DOMAIN, 'EntryAbility', 'onWindowStageCreate');

    windowStage.getMainWindow((err, win) => {
      if (err.code) {
        hilog.error(DOMAIN, 'EntryAbility', 'Failed to obtain main window: %{public}s', JSON.stringify(err));
      } else {
        win.setWindowLayoutFullScreen(true).catch((layoutErr: Error) => {
          hilog.error(DOMAIN, 'EntryAbility', 'Failed to set full screen: %{public}s', layoutErr.message);
        });
      }
    });

    windowStage.loadContent('pages/Index', (err) => {
      if (err.code) {
        hilog.error(DOMAIN, 'EntryAbility', 'Failed to load content: %{public}s', JSON.stringify(err));
        return;
      }
      hilog.info(DOMAIN, 'EntryAbility', 'Succeeded in loading pages/Index');
    });
  }
}
