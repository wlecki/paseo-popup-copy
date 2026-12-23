import type { PluginClientContext } from "@getpaseo/plugin/client";
import { settingsRpc } from "@getpaseo/plugin";
import { allButtons, type Buttons, buttonSettings } from "./shared/buttons";
import { buttonSettingsScreen } from "./client/settings";
import { selectionCopyMenu } from "./client/web";

export default function contribute(client: PluginClientContext) {
  let buttons: Buttons = allButtons;
  const setButtons = (next: Buttons) => void (buttons = next);
  // The popup is not a React component, so it can't use useSettings. It keeps the last values it read,
  // and reads again each time it opens, so a change made on another client shows from the next selection.
  const read = settingsRpc(buttonSettings.id).read;
  const refresh = () =>
    void client
      .rpc(read, {})
      .then((state) => {
        const parsed = state.status === "ready" && buttonSettings.schema.safeParse(state.values);
        if (parsed && parsed.success) setButtons(parsed.data);
      })
      .catch(() => {});
  refresh();
  const removeScreen = client.addSettingsScreen({
    id: "buttons",
    title: "Buttons",
    icon: "SlidersHorizontal",
    Component: buttonSettingsScreen(setButtons),
  });
  // The reply's DOM does not say which agent wrote it, so a quote goes to the focused agent tab. The composer
  // is looked up on each press: a composer from an earlier lookup keeps the prompt it had then.
  const removeMenu = selectionCopyMenu({
    buttons: () => buttons,
    onShow: refresh,
    composer: () => client.composers({ focused: true })[0],
  });
  return () => {
    removeMenu();
    removeScreen();
  };
}
