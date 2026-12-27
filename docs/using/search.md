# Search

Two kinds of search: the search field of a panel, and a search window with every field.

## Search this folder {#filter}

1. Press ++slash++ or ++ctrl+f++, or click the magnifier beside the path.
2. Type part of a name or a pattern. The list shows the hits as you type, from this folder and all its subfolders.
3. The folder button in the field keeps the search to this folder only.
4. ++esc++ shows the whole folder again.

![The 2026 photo folder filtered down to the names that contain IMG_021.](../assets/screenshots/quick-filter.png)

## Search by field {#fields}

The search field understands more than names. Click into the empty field and its menu shows examples:

| Type | Finds |
|---|---|
| `*.mkv` | Every MKV file |
| `IMG_????.jpg` | IMG_ and four characters |
| `#Taxes` | Files with the tag Taxes |
| `width:>=3840 codec:hevc` | 4K videos in HEVC |
| `modified:<7d` | Files changed in the last week |
| `rating:>=4` | Songs and photos with four stars or more |

Width, height, codec, artist, camera, size, modified, duration and every column name work as a field. A typed date follows the date order of your region.

## Saved searches {#saved}

The save button in the field puts the search into the field's menu. Opened later, it searches below whichever folder the panel shows, with the current hits. Opened from another page or inside an archive, it goes to the folder it was saved in.

## The search window {#search}

1. Press ++alt+f7++, ++f9++ or ++ctrl+e++.
2. Fill in what you know:
    - **Name**: patterns such as `*.iso *.img`, or part of a name. `*` stands for any number of characters, `?` for one.
    - **Contains text**: a word inside text and source files.
    - **Search in**: the folder to start from.
    - **Hidden files**, **Size**, **Modified** and **Kind** narrow it down.
3. Press ++enter++. The hits show up in the window.
4. **Open as tab** lists the hits in a panel, where you can copy, move or delete them like any folder. **Save search** keeps it for the search field.

![The search window with the pattern *.iso in the name field, the folder to search in, size, date and kind.](../assets/screenshots/search.png)

## The index {#index}

Search and folder sizes are fast because CannonCommander keeps an index of each source. It reads busy folders more often and quiet ones less often, between every 5 minutes and every 12 hours, so files other containers change show up too.

**Settings > Sources** shows each source with its files and when it was last read. **Read all again** starts a fresh read.

![Settings, Sources: the shares with 182,344 files, the cache, a USB stick without an index and the remotes, and the index card below.](../assets/screenshots/sources.png)

Disks and pools are never indexed, so a sleeping disk stays asleep.
