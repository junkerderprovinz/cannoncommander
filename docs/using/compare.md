# Compare and sync

## Compare two folders {#compare}

1. Open one folder in each panel and press ++ctrl+shift+c++ or choose **Tools > Compare folders**.
2. The window counts what is the same, what is newer on either side and what exists on one side only.

![The compare window: 4 the same, 1 newer on the left, 2 newer on the right, 3 only on the left, 1 only on the right.](../assets/screenshots/compare.png)

3. **Mark differences** marks every differing file in both panels, with a badge that says why.

![Both panels with the differing files marked and badges such as only here, older and newer.](../assets/screenshots/compare-marked.png)

With the differences marked, ++f5++ copies them across.

**View > Browse in sync** keeps both panels in step: open a subfolder on one side and the other follows.

## Synchronise {#sync}

1. In the compare window, click **Synchronise**, or choose **Tools > Synchronise**.
2. Pick the **Direction**: to the left, both, or to the right.
3. Pick **Compare by**: size and date is quick, content reads every file and catches what size and date miss.
4. Turn on **Include subfolders** if you want them.
5. **Mirror** also deletes from the target what the source does not have. Deleted items go to the trash.
6. Check the steps in the preview and switch off any you do not want.
7. Click **Synchronise**. It runs as a job.

![The synchronise window: direction, compare by, subfolders, mirror, and a preview of six steps with copy and replace.](../assets/screenshots/sync.png)

**Plan in ArrowLoop** hands the folder pair to [ArrowLoop](https://github.com/junkerderprovinz/arrowloop) as a recurring sync job. Set its address and token under **Settings > Integrations > ArrowLoop** first.

## Compare two files {#diff}

Mark one file in each panel and choose **Tools > Compare files**. Text files show side by side with the changes highlighted.

## Duplicate files {#duplicates}

1. Open the folder and choose **Tools > Duplicate files**.
2. Pick what **Same means**: name and size, or size only, which also finds renamed copies.
3. Choose **Keep newest**, **Keep oldest** or tick the copies yourself.
4. **Delete copies** deletes them, into the trash while **Use the bin** is on. One copy always stays.

![The duplicate files window: one group, a photo that exists in 2026 and in Holiday, with the choice of which to keep.](../assets/screenshots/duplicates.png)

## Disk usage {#disk-usage}

++alt+d++ shows what takes the space below the current folder, as a tree, as tiles, by file type or as a list of the largest files. Tiles are coloured by the kind of file a folder holds most, or by age. **Open here** shows the folder in the panel, **Delete** removes what you picked.

On Unraid, **Drives** shows every disk and pool with its fill level, temperature, last parity check or scrub, and when it will likely be full. Admins also get the [storeroom](../configuration/unraid.md#storeroom) for what nothing on the server uses.

![Disk usage of the user shares as tiles: backups with 107 GB is the largest, then system, isos, downloads, movies and series.](../assets/screenshots/disk-usage.png)

## Clean up {#cleanup}

**Tools > Clean up** finds empty folders and messy names below a folder and tidies them in one go. Deleted items go to the trash.
