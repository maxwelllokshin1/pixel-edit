# Pixel Edit

A simple pixel art editor. Draw, animate and export pixel art, with a color wheel, matching colors and gradients built in. It works offline.

![The Pixel Edit window with a pixel art sunset](docs/editor.png)

## Download

Copy the command for your computer, paste it into a terminal and press Enter.

### Mac

Needs macOS 11.3 or newer and [Homebrew](https://brew.sh). Works on Intel and Apple chips. Open **Terminal** and paste:

```sh
brew tap maxwelllokshin1/pixel-edit https://github.com/maxwelllokshin1/pixel-edit && brew install --cask maxwelllokshin1/pixel-edit/pixel-edit
```

This puts Pixel Edit in your Applications folder. The first time you open it, macOS will block it because it is not registered with Apple. Go to **System Settings > Privacy & Security** and click **Open Anyway**. On older versions of macOS, right-click the app and choose **Open**.

If you already have Pixel Edit in Applications, add `--force` to the end of the command to replace it.

To update, quit Pixel Edit and run:

```sh
brew reinstall --cask maxwelllokshin1/pixel-edit/pixel-edit
```

To remove it:

```sh
brew uninstall --cask maxwelllokshin1/pixel-edit/pixel-edit
```

Updating or removing the app does not touch your projects.

### Windows

Needs Windows 10 or newer. Open **PowerShell** and paste:

```powershell
$f = "$env:TEMP\PixelEdit-Setup.exe"; Invoke-WebRequest -UseBasicParsing https://github.com/maxwelllokshin1/pixel-edit/releases/latest/download/PixelEdit-Setup.exe -OutFile $f; Start-Process $f /S -Wait
```

Then open **Pixel Edit** from the Start menu. Run the command again to update. To remove it, go to **Settings > Apps**.

### Linux

On Ubuntu, Debian, Mint and other systems that use `apt`:

```sh
curl -fL -o /tmp/pixel-edit.deb https://github.com/maxwelllokshin1/pixel-edit/releases/latest/download/pixel-edit.deb && sudo apt install -y /tmp/pixel-edit.deb
```

On Fedora, Arch and others:

```sh
curl -fL https://github.com/maxwelllokshin1/pixel-edit/releases/latest/download/pixel-edit-linux.tar.gz | sudo tar -xz -C /usr/local
```

Then open **Pixel Edit** from your apps menu, or type `pixel-edit`. Run the command again to update. To remove it, use `sudo apt remove pixel-edit`, or on the others `sudo rm -r /usr/local/bin/pixel-edit /usr/local/share/pixel-edit /usr/local/share/applications/pixel-edit.desktop`.

On Windows and Linux, Pixel Edit opens in its own window using a browser you already have. Edge, Chrome, Brave or Chromium works best. With Firefox it opens in a tab.

### Without installing

Download [Pixel Edit.html](dist/Pixel%20Edit.html) and open it in any modern browser.

## What it does

### Draw

Pencil, eraser, fill, shapes, gradients, shading, layers and mirror drawing. Select with a box, lasso or magic wand, then move, resize, turn or flip.

### Find colors that go together

Pick a color with the wheel or a hex code. Pixel Edit suggests up to 5 colors that suit it, with tips on how to use each one, plus gradients and ready-made palettes.

![Colors that go well with red, shown with their hex codes](docs/colors.png)

### Animate

Draw frame by frame, set the speed, and save a GIF. You can also open a GIF to edit it or change its speed.

![A bouncing slime being animated, with the previous frame shown faintly](docs/animation.png)

The finished GIF:

![The bouncing slime](docs/slime.gif)

### Export

PNG, GIF and sprite sheets for games. Projects save as `.pixeledit` files, which open on every system.

## Build it yourself

- **Mac app and HTML file:** on a Mac with Xcode and Node.js, run `./build.sh`. It installs the app in Applications and writes both downloads to `dist`.
- **Windows and Linux packages:** GitHub builds and tests these on every push. To publish a release, push a version tag, such as `git tag v1.0.0 && git push origin v1.0.0`.

## Credits

Fonts: [Pixelify Sans](web/PixelifySans-OFL.txt) and [VT323](web/VT323-OFL.txt), both under the SIL Open Font License.
