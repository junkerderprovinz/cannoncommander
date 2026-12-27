# Panels and tabs

![Two panels: downloads with two more tabs on the left, backups on the right, the sidebar with shortcuts, remotes and the folder tree.](../assets/screenshots/panels-dark.png#only-dark)
![Two panels: downloads with two more tabs on the left, backups on the right, the sidebar with shortcuts, remotes and the folder tree.](../assets/screenshots/panels-light.png#only-light)

## The parts of the window {#parts}

- **Sidebar** on the left: shortcuts, remotes and the folder tree. ++ctrl+b++ hides it.
- **Two panels**, each with a folder. The active panel shows its cursor row in your accent colour.
- **Menu bar** at the top: File, Edit, View, Go, Tools and Help. ++f10++ opens it from the keyboard.
- **Status line** under each panel: how many items, what is marked, free space, and on Unraid where new files land.

Beside the path of each panel sit **Back**, **Up one level** and **Refresh**.

## Moving around {#moving}

| Do this | Key |
|---|---|
| Switch between the panels | ++tab++ |
| Up one level | ++backspace++ or ++alt+arrow-up++ |
| Back and forward | ++alt+arrow-left++ and ++alt+arrow-right++, or the mouse's side buttons |
| Jump to a file | Type the first letters of its name |
| Type a path | ++ctrl+l++ |
| Folder history | ++alt+arrow-down++ |
| One window or two windows | ++ctrl+1++ and ++ctrl+2++ |
| Swap the panels | ++ctrl+u++ |
| Open this folder in the other panel | ++ctrl+period++ |
| Read the folder again | ++ctrl+r++ |

Type `bash`, `cmd` or `terminal` into the path field and press ++enter++ to open a [terminal](../integrations/terminal.md) there.

## Tabs {#tabs}

| Do this | How |
|---|---|
| New tab with the current folder | ++ctrl+t++, the **+** after the tabs, or a double click on the empty tab bar |
| Switch tabs | ++ctrl+tab++ and ++ctrl+shift+tab++ |
| Close a tab | ++ctrl+w++ or a middle click |

A right click on a tab can duplicate it, lock it to its folder or close all the others.

## Your last session {#session}

After a restart or a new sign-in, both panels reopen with their tabs and folders, and the last active panel is active again. A folder that is gone opens the nearest folder above it. Turn off **Settings > General > Reopen last session** to start the left panel in the **Start folder** instead.

## The sidebar {#sidebar}

- **Add a shortcut**: drag folders onto the **Shortcuts** card, or click the **+** beside its heading to add the current folder.
- **Reorder**: drag a shortcut up or down, or use its right-click menu, which can also rename it.
- **Remove**: click the pin that shows when you point at a shortcut, or pick **Remove from the sidebar**. This works for Home, Downloads, the trash and the other fixed rows too. The **+** brings them back from its **Hidden** list.

In the desktop app, ++f2++ on a drive or **Rename drive** in its menu gives it a name such as "Data (D:)". The path stays the same, so shortcuts and tabs keep working.

## The menu bar {#menus}

Every command sits in a menu with its key beside it.

![The View menu open: one or two windows, sidebar, preview, hidden files, layout, group, sort and window profiles.](../assets/screenshots/menu-view.png)

## Find a command {#palette}

++ctrl+k++ opens the command search. Type a few letters and press ++enter++. It finds the folders you open often too.

![The command search with the word compare typed in, listing Compare files and Compare folders.](../assets/screenshots/palette.png)

## Marking files {#marking}

| Do this | How |
|---|---|
| Mark the row and move down | ++insert++ |
| Add single files | ++ctrl++ and a click |
| Mark a range | ++shift++ and a click |
| Mark by pattern, such as `*.jpg` | ++plus++ |
| Invert the selection | ++asterisk++ |
| Clear it | ++minus++ or ++esc++ |
| Mark everything | ++ctrl+a++ |

A right click opens the [context menu](context-menu.md). ++shift++ and a right click add the rarer commands.

## Unraid in view {#unraid}

On Unraid, files that still sit on the cache carry a **Cache** badge, and the status line names where new files land, such as **Cache → Array**. A sleeping disk shows its folders from the index and stays asleep until a file on it is needed, and a note says when it spins up.

## Window profiles {#profiles}

**View > Window profiles** saves both panels with their tabs and list columns under a name, so you can load the same setup later.
