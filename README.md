# Paseo popup copy

A [Paseo](https://paseo.sh) plugin. Select text in an agent reply and a small popup shows up:

![Copy and Quote popup over a selected reply](images/listing-cover.png)

- **Text**: copies the text as you see it.
- **Markdown**: copies it with formatting (lists, bold, code). Same as Ctrl+C on a reply.
- **Code**: puts it on one line and wraps it in backticks, like `` `npm run build` ``.
- **Quote, Copy**: copies it as a `>` quote.
- **Quote, Add to chat**: adds it to the end of your prompt as a `>` quote, with an empty line after it.

Add to chat uses the focused agent tab. If no agent tab is focused, it copies the quote instead.

The row's label shows the result: Copied, Added, or Copied instead. If it didn't work, it says Copy failed or Not added.

![Add to chat keeps your draft and adds the quote under it](images/listing-quote.png)

![The popup says Copied, or Copy failed in red](images/listing-feedback.png)

Every button can be switched off in the plugin's settings (Settings > Plugins, cog icon).

![Plugin settings with a switch for each button](images/listing-settings.png)

Works in the desktop and web apps. On iOS and Android the system selection menu is used, so there's no popup. Needs Paseo 0.16 or newer.

## Install

```bash
paseo plugin install github:wlecki/paseo-popup-copy
```

## Credits

The popup is based on the one in [paseo-chat-polish](https://github.com/lthieu96/paseo-chat-polish) by Hieu Le (MIT).

## License

MIT
