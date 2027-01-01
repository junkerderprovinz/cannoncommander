# Copy and move

Copies, moves and deletes run as jobs on the server. You keep working, and a job keeps going when you close the page.

## Copy files to the other panel {#copy}

1. Open the target folder in one panel and the files in the other.
2. Mark the files. See [Marking files](panels.md#marking).
3. Press ++f5++ to copy or ++f6++ to move.
4. The window asks **Copy?** or **Move?** and shows what goes where. Change the target under **To** if you like, and click **Copy** or **Move**.

![The copy window: a film and a zip file from downloads to backups.](../assets/screenshots/copy.png)

**Check afterwards** reads the copy again and compares the checksums. Owner, permissions and modification time always come along.

Within one disk or pool even a large film is copied at once. Both copies share their data and only take more space when you change one of them. This works on Btrfs, APFS (Mac), most XFS disks and ZFS pools with block cloning. Elsewhere the copy is written in full.

You can also drag files from one panel to the other, or use ++ctrl+c++, ++ctrl+x++ and **Edit > Paste**. While you drag, ++ctrl++ copies, ++shift++ moves and ++alt++ makes a symbolic link (on a Mac: Option, Command, or both). A badge at the pointer says what the drop will do. Without a key a drag copies.

For a second name of the same file that takes no space, use **Hard link** from the [context menu](context-menu.md#shift). It works on the same disk or pool.

## When a name is taken {#conflicts}

If a name already exists in the target, a window shows both versions side by side and marks which is newer or larger. Click **Replace**, **Skip** or **Keep both**, one name at a time. Tick **Use for all** to answer every name left in one go, with **Replace only newer** as a fourth choice. A move offers **Replace** first, a copy **Keep both**.

![The conflict window for Taxes 2025.xlsx: the new file, larger and newer, beside the one already in backups/documents, with Replace, Skip and Keep both.](../assets/screenshots/conflict.png)

## Who uses a folder {#used-by}

When CannonCommander can reach Docker or libvirt, as on Unraid, the move, rename and delete windows list the containers and VMs that use what you marked, with the path each one sees. If one of them uses the whole folder, you are asked before anything happens, also for a paste, a drop or a rename in the row.

![The move window for the isos folder, listing the container netbootxyz, which sees it as /assets, and the VM Ubuntu with its ISO file.](../assets/screenshots/move-in-use.png)

## While a job runs {#running}

After you confirm, the window stays and shows the job: the share done, the speed and the files on their way. **More details** adds a graph of the speed with the time left. The window closes by itself when the job went well. Tick **Keep this window open when done** to read the result first, or click **In the background** to send it away. After an error it stays open with **Retry**, and a finished copy or move offers **Open target**.

## Follow the jobs {#jobs}

**Tools > Jobs** or ++alt+4++ shows everything that runs.

![The jobs window: a finished copy of an ISO file to backups, with the choice between one job after another and all at the same time.](../assets/screenshots/jobs.png)

For each job you can:

- pause and resume it,
- limit its speed,
- cancel it, or retry it after an error,
- change the order by dragging, with the arrows or with ++alt+arrow-up++ and ++alt+arrow-down++.

**Several jobs** decides whether they run **One after another**, which is kind to the disks, or **At the same time**. Under **Settings > General** you also set a speed for all jobs together and a note in the browser or in Unraid when a long job is done.

![Settings, General: start folder, deleting, and the jobs with their speed limit, the parity check and notifications.](../assets/screenshots/settings-general.png)

Jobs pick up again after the container restarts. A cancelled copy started again with the same files and target goes on where it stopped.

## Unraid's own checks {#unraid}

Before a copy starts, CannonCommander checks what Unraid would do:

- **Parity check running**: with **Wait during a parity check** on (Settings > General, the default), copies of 2 GB and more wait until the check is done, and for smaller ones you choose **Now** or **Afterwards**.
- **Not enough room**: when no disk of the share has space above its minimum free space, it says so before the copy would stop halfway, and offers a disk that has room.
- **Disk share and user share**: copying between `/mnt/disk1/x` and `/mnt/user/x` would cut the file to 0 bytes. CannonCommander stops that and offers a safe way.
- **Hard links**: a copy of a hard-linked file takes the space again, and a move across shares or pools breaks the link. The window says so and offers a hard link where one works.

## Undo {#undo}

++ctrl+z++ takes back the last copy or move. See [Trash and undo](trash.md#undo).
