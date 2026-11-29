import type { PluginClientContext } from "@getpaseo/plugin/client";
import { settingsRpc } from "@getpaseo/plugin";
import { allButtons, type Buttons, buttonSettings } from "./shared/buttons";
import { appendBlock } from "./client/format";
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
  // The reply's DOM does not say which agent wrote it, so the quote goes to the focused agent tab.
  const removeMenu = selectionCopyMenu({
    buttons: () => buttons,
    onShow: refresh,
    addToChat: (quote) => {
      const [composer] = client.composers({ focused: true });
      if (!composer) return false;
      const prompt = appendBlock(composer.prompt, quote);
      composer.setPrompt(prompt);
      void composer.focus({ selection: { start: prompt.length, end: prompt.length } }).catch(() => {});
      return true;
    },
  });
  return () => {
    removeMenu();
    removeScreen();
  };
}
