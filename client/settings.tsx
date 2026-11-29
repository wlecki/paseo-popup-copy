import { useSettings } from "@getpaseo/plugin/client";
import { SettingsAction, SettingsCard, SettingsRow, SettingsSection, SettingsSwitch } from "@getpaseo/plugin/client/ui";
import { useEffect } from "react";
import { type Buttons, buttonSettings } from "../shared/buttons";

const sections: Array<[string, Array<[keyof Buttons, string]>]> = [
  [
    "Copy",
    [
      ["text", "Text"],
      ["markdown", "Markdown"],
      ["code", "Code"],
    ],
  ],
  [
    "Quote",
    [
      ["quoteCopy", "Copy"],
      ["addToChat", "Add to chat"],
    ],
  ],
];

/** A settings screen with one switch per popup button. Values also go to `onChange`, so this client's popup updates at once. */
export function buttonSettingsScreen(onChange: (buttons: Buttons) => void) {
  return () => <ButtonSettings onChange={onChange} />;
}

function ButtonSettings({ onChange }: { onChange: (buttons: Buttons) => void }) {
  const settings = useSettings(buttonSettings);
  const values = settings.status === "ready" ? settings.values : undefined;
  useEffect(() => void (values && onChange(values)), [values, onChange]);
  if (settings.status === "invalid" || settings.status === "error") {
    return (
      <SettingsSection title="Popup buttons">
        <SettingsCard>
          <SettingsAction
            label="Can't read the saved settings"
            hint={settings.error}
            actionLabel="Reset"
            onPress={() => void settings.reset()}
          />
        </SettingsCard>
      </SettingsSection>
    );
  }
  return (
    <>
      {sections.map(([title, rows]) => (
        <SettingsSection key={title} title={title}>
          <SettingsCard>
            {rows.map(([key, label]) => (
              <SettingsSwitch
                key={key}
                label={label}
                value={values?.[key] ?? false}
                disabled={!values || settings.saving}
                onValueChange={(on) =>
                  values && settings.status === "ready" && void settings.save({ ...values, [key]: on }, settings.revision)
                }
              />
            ))}
          </SettingsCard>
        </SettingsSection>
      ))}
      {settings.saveError && (
        <SettingsCard>
          <SettingsRow label="Couldn't save" error={settings.saveError} />
        </SettingsCard>
      )}
    </>
  );
}
