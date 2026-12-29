# Editor

A text and code editor in the browser, for the compose file or a config you would otherwise open over SSH.

## Edit a file {#edit}

1. Put the cursor on a file, or mark several.
2. Press ++f4++. Each file opens in a tab.
3. Change it and press ++ctrl+s++.

![The editor with a compose file and a Go file open in tabs, syntax colours, line numbers and a status bar.](../assets/screenshots/editor.png)

++shift+f4++ makes a new file and opens it. In the desktop app, **Editor for F4** under **Settings > General** can hand text files to another program instead. The built-in editor then sits in the file's context menu.

## Handy keys {#keys}

| Key | Does |
|---|---|
| ++ctrl+s++ | Save |
| ++ctrl+f++ and ++ctrl+h++ | Find, find and replace |
| ++f3++ and ++shift+f3++ | Next and previous match |
| ++ctrl+g++ | Go to a line |
| ++ctrl+d++ | Duplicate the line |
| ++alt+arrow-up++ and ++alt+arrow-down++ | Move the line |
| ++ctrl+slash++ | Comment the line in or out |
| ++ctrl+tab++ and ++ctrl+w++ | Next tab, close the tab |

Find and replace can match case, whole words or a regular expression. **More commands** has the rest, such as sorting lines, changing case and folding.

## The status bar {#status}

At the bottom: line and column, the indentation, the line endings, the encoding and the language. Click one to change it. The encoding can read the file again in another one or convert it on save. **Wrap lines** breaks long lines at the window edge.

## Vim keys {#vim}

**Settings > Keyboard shortcuts > Vim keys in the editor** switches the editor to vim's modes and keys.

## When someone else changed the file {#conflict}

If the file changed on the server while you edited it, CannonCommander does not overwrite it. Your version stays in the editor, so copy what you need and reload the file before you save.

If a file needs administrator rights, such as the `hosts` file of Windows, the desktop app asks for them when you save. The file keeps its owner and its permissions.
