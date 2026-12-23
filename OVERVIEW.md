# Popup copy

Select text in an agent reply and a small popup appears above it with copy options:

- **Text**: the text as shown on screen.
- **Markdown**: the selection with its Markdown formatting (lists, bold, links, code blocks), the same as Ctrl+C or Cmd+C on a reply.
- **Code**: the text on one line, with line breaks turned into spaces, wrapped in an inline code span. If the text has backticks, a longer fence keeps it one span.

A second row, **Quote**, has **Copy** and **Add to chat**. Copy copies the selection as a Markdown blockquote, with `> ` before each line. Add to chat adds the selection as a Markdown blockquote, followed by an empty line, to the end of the focused agent's prompt and puts the cursor after it. If no agent tab is focused, it copies the quote instead.

After you press a button, the row's label says what happened: Copied, Added, or Copied instead. If the clipboard or the prompt didn't take the text, it says Copy failed or Not added.

Press Escape, click elsewhere, or clear the selection to close the popup. Escape then only closes the popup and doesn't interrupt the agent (a browser without popover support still does both).

## Setup

Every button is on by default. To hide some, open the plugin's settings in Settings > Plugins and switch them off. A row with no buttons left is hidden, and with every button off the popup doesn't show. The settings are saved on the host, so all your apps connected to it use them.

Works in the desktop and web apps. iOS and Android use the system text selection menu, so the popup does not show there.

## Limits

The popup shows only for agent replies, not for your own prompts or tool output. The plugin reads only the current text selection, and writes only to the clipboard or the focused agent's prompt. The only thing it saves is the button settings, on the host. It sends nothing over the network.

The popup is based on the one in paseo-chat-polish by Hieu Le (MIT).
