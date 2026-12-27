# App stores

CannonCommander is in the app stores of MOS, ZimaOS, CasaOS and umbrelOS, and TrueNAS takes it as a ready-made file. Each install shows the system's own storage folder.

=== "MOS"

    1. Open the [MOS Hub](https://mos-official.net/apps.html?search=CannonCommander) on your server.
    2. Search for **CannonCommander** and install it.
    3. Open it from the app list. It shows `/mnt/cache`.

=== "ZimaOS and CasaOS"

    1. Add the [community store](https://github.com/junkerderprovinz/zimaos-apps#install) to the App Store. The link shows how.
    2. Search for **CannonCommander** and install it.
    3. Open it from the dashboard. It shows `/DATA`.

=== "umbrelOS"

    1. Add the [community app store](https://github.com/junkerderprovinz/umbrel-apps#install) in the umbrelOS App Store.
    2. Install **CannonCommander** from it.
    3. Open it from the home screen. It shows umbrelOS's storage folder.

=== "TrueNAS"

    1. Copy the [TrueNAS file](https://github.com/junkerderprovinz/truenas-apps/blob/main/apps/cannoncommander.yaml).
    2. In TrueNAS, open **Apps**, then **Discover Apps**, and choose **Install via YAML** in the menu beside **Custom App**.
    3. Name the app `cannoncommander` and paste the file. Replace `tank` with the name of your pool and save.
    4. Open `http://<your server>:8480`. It shows your pools.

To show other folders, add them under **Settings > Sources**. See [Folders](../configuration/folders.md).

Set a password before others can reach CannonCommander: [First start](first-start.md).
