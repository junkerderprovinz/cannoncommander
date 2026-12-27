# Trash and undo

Deleted files go to a trash on the same share first, so a wrong ++f8++ costs nothing.

## Delete {#delete}

1. Mark the files.
2. Press ++f8++ or ++del++.
3. Click **Into the trash**.

**Delete for good** in the same window skips the trash and asks for a second click first. ++shift+del++ opens the window with deleting for good in front. With **Use the bin** off, the window offers only **Delete for good**.

![The delete window for setup-notes.md: it goes into the trash and can be restored for 30 days, with the buttons Delete for good and Into the trash.](../assets/screenshots/delete.png)

The window also lists the containers and VMs that use what you delete, see [Who uses a folder](jobs.md#used-by).

## Get a file back {#restore}

1. Choose **Go > Trash**, or click **Trash** in the sidebar.
2. Find the file. The list shows where it came from, who deleted it and when.
3. Click **Restore**. It goes back to its old place.

![The trash: three deleted items with their origin, size, date and who deleted them, and when the next one is gone for good.](../assets/screenshots/trash.png)

Mark several and use **Restore selection**, or **Empty the trash** to free the space.

## Settings {#keep}

Under **Settings > General > Deleting**:

- **Ask before deleting** shows what goes before it is deleted. Off, ++f8++ deletes at once.
- **Use the bin** sends deleted files to the trash. Off, they are gone at once.
- **Keep for** removes everything from the trash for good after 7, 14, 30 or 90 days. The default is 30.

![Settings, General: the start folder, deleting with the bin and how long to keep it, and the jobs.](../assets/screenshots/settings-general.png)

The desktop app uses the system's trash instead, the Recycle Bin on Windows. On a drive without one, such as a network drive, it asks whether to delete for good.

## Undo {#undo}

++ctrl+z++ takes back the last rename, new folder or file, copy, move, link or delete into the trash. **Edit > Recent actions** lists the last ten, so you can pick an older one.
