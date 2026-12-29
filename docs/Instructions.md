# Sending ALPENGLOW GP to a friend

Your friend plays on their own computer, starts a new career there, and never sees your saves.

## What you do
1. Open the Terminal app and type these two lines, pressing Enter after each:

   ```
   cd /path/to/the/game/folder
   npm run pack
   ```

   (Type `cd ` with a space, then drag the game folder into the window, and it fills in the path for you.)
2. The game is now in one file: `dist/alpenglow-gp.zip`, a few megabytes.
3. Send that file by email, chat, a shared folder or a USB stick.

Always send this zip, not the whole game folder. The folder also holds your saves (`data`) and backups. The zip never does.

## What your friend does
First, unpack the zip (double-click it; on Windows, right-click and choose "Extract All"). Then pick one of the two ways.

### Way 1: without Docker (easiest)
1. Install Node.js from https://nodejs.org. Choose the version marked LTS.
2. In the unpacked `alpenglow-gp` folder:
   - **Windows:** double-click `start-windows.bat`. If a blue warning appears, choose "More info", then "Run anyway".
   - **Mac:** double-click `start-mac.command`. If the Mac refuses, open System Settings > Privacy & Security, scroll down and choose "Open Anyway".
   - **Linux:** run `sh start-mac.command` in a terminal.
3. The game opens in the browser. If it does not, go to http://localhost:5173.
4. To stop, close the black window that opened.

Saves are kept in the folder `data` inside the game folder.

### Way 2: with Docker
1. Install Docker Desktop from https://www.docker.com and start it.
2. Open a terminal in the unpacked folder and type:

   ```
   docker compose up -d --build
   ```

   The first time takes a few minutes and needs the internet.
3. Open http://localhost:5173.
4. To stop: `docker compose down`. Saves stay for next time.
   Careful: `docker compose down -v` deletes the saves.

## If something goes wrong
| What you see | What to do |
|---|---|
| "Port 5173 is already in use", or "port is already allocated" | The game may already be running, so try http://localhost:5173 first. Otherwise use another number. Without Docker, on Mac or Linux: `PORT=5200 node server/index.js`. With Docker: put a file named `.env` next to `compose.yaml` with the line `ALPENGLOW_PORT=5200`, then start again. Open http://localhost:5200. |
| "node is not recognized" or "Please install Node.js" | Install Node.js, then open the start file again. |
| "Cannot connect to the Docker daemon" | Start Docker Desktop, wait until it says it is running, try again. |
| The picture is slow | In the game: Settings, then a lower quality. Close other heavy programs. |

## Good to know
- The game can only be reached from the computer it runs on. Nobody else on the network can open it.
- A new version of the game: unpack it into a new folder. Without Docker, copy the old `data` folder into it to keep the saves. With Docker, run `docker compose up -d --build` in the new folder; the saves are found again.
- Playing with Docker and without Docker uses two separate sets of saves. To copy the saves from the `data` folder into Docker (this replaces drivers that have the same save file there), run this in the game folder after the game has been started with Docker once:

  ```
  docker run --rm -v alpenglow-gp_saves:/data -v "./data:/from:ro" alpine:3 sh -c "cp -R /from/. /data && chown -R 1000:1000 /data"
  ```

  Your browser remembers which driver you used, so the game continues with that one.

## For people who change the game
- Unit tests: `docker compose run --rm --build test`
- Browser tests: `docker compose --profile e2e run --rm --build e2e` (drawn without a graphics card, so speed and driving are not checked)
