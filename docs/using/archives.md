# Archives and checksums

## Pack files {#pack}

1. Mark the files and folders.
2. Press ++alt+p++ or choose **File > Pack**.
3. Give the archive a **Name**. It lands in the **Folder** below, which starts with the other panel's folder.
4. **More options** opens the rest:
    - **Format**: **zip** opens on every system without an extra program, **tar.zst** is the fastest and keeps rights and owners, **7z** packs the smallest, and **rar** needs the rar program on the server.
    - **Compression**: photos, videos and music hardly get smaller, so **None** saves time for them.
    - **Password**: zip, 7z and rar encrypt with AES-256.
5. Click **Pack**. It runs as a job.

![The Pack window: two files, the name of the archive and the target folder.](../assets/screenshots/pack.png)

## Look inside an archive {#browse}

Double click an archive, or press ++enter++ on it. It opens like a folder, read only. Copy single files out of it with ++f5++.

![A zip file of holiday photos opened like a folder in the left panel, with the note inside an archive, read only.](../assets/screenshots/archive.png)

## Unpack {#unpack}

1. Mark one or more archives, or files inside an open archive.
2. Press ++alt+u++ or choose **File > Unpack**.
3. Check the **Folder**. **Into a folder of its own** keeps each archive's files apart.
4. Choose what happens **When it exists already**: Skip, Keep both or Replace. An encrypted archive asks for its password.
5. Click **Unpack**.

ZIP, 7z, RAR, TAR and its compressed kinds all unpack.

## Test an archive {#test}

**File > Test archive** reads every file in the archive without unpacking it. Damaged archives stay marked red in the list.

## Checksums {#checksums}

1. Mark the files and choose **File > Make checksums**.
2. Pick the **Method**. SHA-256 is what most downloads list, BLAKE3 is the fastest.
3. Copy a single checksum, or save them all as a `.sha256` file next to the files.

![The Make checksums window: SHA-256 chosen for three ISO files, with a field to save them as a .sha256 file.](../assets/screenshots/checksums.png)

**File > Check checksums** compares files against such a list, from a file or pasted in.

## Split and combine {#split}

**File > Split file** cuts a large file into parts of a size you choose. **File > Combine** puts the parts back together.
