# Views and columns

Each folder can have its own view, and CannonCommander remembers it.

## Pick a view {#layout}

1. Open the folder.
2. Choose **View > Layout** and one of the nine views, or press ++ctrl+shift+v++ to step through them.

![The View menu with the Layout submenu: details, compact, list, content, columns, tiles, large tiles, gallery and drives.](../assets/screenshots/menu-layout.png)

| View | Good for |
|---|---|
| Details | Everything at a glance, with the columns you choose |
| Compact and List | Many files in little room |
| Content | Files with a line of what is inside |
| Columns | Deep folder trees, one column per level |
| Tiles and Large tiles | Photos and videos with thumbnails |
| Gallery | One big picture and a strip of the rest |
| Drives | Disks and pools with their fill level |

In tiles and large tiles every name shows in full, over as many lines as it needs.

A folder of photos in large tiles, in one wide panel (++ctrl+1++):

![A folder of photos from 2026 shown as large tiles in one wide panel.](../assets/screenshots/gallery-dark.png#only-dark)
![A folder of photos from 2026 shown as large tiles in one wide panel.](../assets/screenshots/gallery-light.png#only-light)

## Choose columns {#columns}

The details view has 144 columns to choose from: the usual name, size and dates, and also Unraid's disk and share, permissions, video codec, length and director, artist, album, BPM and rating, camera, lens and white balance, a document's keywords and editing time, sender and recipients of saved mails, a program's product name, checksums and more. A column that belongs to more than one group, such as the length of a song or a film, is listed under each of them.

1. Choose **View > Choose columns**.
2. Tick the columns you want and click **Apply**.
3. Drag a column header in the list to move it, and its right edge to change its width. A double click on that edge makes the column just wide enough for its content. The name moves like any other column, so in a music folder the track number can stand before it.

![The columns window, grouped into general, storage, permissions, media, video, music, photos, documents, archives, disk images, programs and checksum.](../assets/screenshots/columns.png)

### Columns for each folder {#folder-columns}

Columns belong to the folder you change them in, and its subfolders show the same ones until one of them gets its own. Where no folder above has changed them, a folder shows the default columns. Each panel shows the columns of its own folder.

Right-click the column header for three more choices. The columns window has them at the bottom too:

- **Apply to this folder and subfolders** gives every folder below this one the same columns, including those that had their own.
- **Apply to all folders** makes this folder's columns the default for every folder and drops the columns the other folders kept.
- **Reset this folder's columns** gives the folder the columns of the folder above it again.

**Restore defaults** brings back the name, size and date columns in every folder.

## Group, sort and flat view {#group}

- **View > Group** puts the files in groups by kind, date or size.
- **View > Sort** sorts by name, size, date or type. A click on a column header does the same.
- **View > Flat view** (++ctrl+shift+b++) shows the files of all subfolders in one list.
- **View > Only on the cache** shows only what still waits on Unraid's cache.

## Thumbnails {#thumbnails}

Photos and videos get thumbnails from ffmpeg, made in the background. Switch them off under **Settings > File list > Videos and pictures** if the server is short on power.
