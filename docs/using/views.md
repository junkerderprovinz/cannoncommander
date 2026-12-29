# Views and columns

Each folder keeps its own view and its own columns.

## Pick a view {#layout}

Choose **View > Layout** and one of the nine views, press ++ctrl+shift+v++ to step through them, or use the view button beside a panel's search.

![The View menu with the Layout submenu: details, compact, list, content, columns, tiles, large tiles, gallery and drives.](../assets/screenshots/menu-layout.png)

| View | Good for |
|---|---|
| Details | Everything at a glance, with the columns you choose |
| Compact and List | Many files in little room |
| Content | Files with a line of what is inside |
| Columns | Deep folder trees, one column per level |
| Tiles and Large tiles | Photos and videos with thumbnails, every name in full |
| Gallery | Square pictures without names, packed close |
| Drives | Disks and pools with their fill level |

In the list view, a column is as wide as its longest name, and the mouse wheel scrolls sideways.

++ctrl++ and the mouse wheel over the list zoom from compact rows through ever larger tiles to the gallery.

Large tiles in one wide panel (++ctrl+1++):

![A folder of photos from 2026 shown as large tiles in one wide panel.](../assets/screenshots/gallery-dark.png#only-dark)
![A folder of photos from 2026 shown as large tiles in one wide panel.](../assets/screenshots/gallery-light.png#only-light)

## Choose columns {#columns}

The details view has 144 columns: besides name, size and dates, Unraid's disk and share, permissions, video codec, length and director, artist, album, BPM and rating, camera, lens and white balance, a document's keywords and editing time, sender and recipients of saved mails, a program's product name, checksums and more.

1. Choose **View > Choose columns**.
2. Tick the columns you want and click **Apply**.
3. Drag a column header to move it, or its right edge to resize it. A double click on the edge fits the column to its content. The name column moves too, so in a music folder the track number can stand before it.

![The columns window with a search field and the column groups side by side, starting with General, Music and Documents.](../assets/screenshots/columns.png)

A right click on the column header shows or hides single columns by group.

### Columns for each folder {#folder-columns}

Columns belong to the folder you change them in, and its subfolders inherit them until one gets its own. Otherwise a folder shows the default columns.

The columns window and the header's right-click menu also offer:

- **Apply to this folder and subfolders** gives every folder below this one the same columns, including those that had their own.
- **Apply to all folders** makes this folder's columns the default for every folder and drops the columns the other folders kept.
- **Reset this folder's columns** gives the folder the columns of the folder above it again.

**Restore defaults** brings back the name, size and date columns in every folder.

## Group, sort and flat view {#group}

- **View > Group** puts the files in groups by kind, date or size.
- **View > Sort** sorts by name, size, date or type, as does a click on a column header.
- **View > Flat view** (++ctrl+shift+b++) shows the files of all subfolders in one list.
- **View > Only on the cache** shows only what still waits on Unraid's cache.

## Thumbnails {#thumbnails}

ffmpeg makes thumbnails for photos and videos in the background. On a slow server, switch them off under **Settings > File list > Videos and pictures**.
