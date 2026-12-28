cask "pixel-edit" do
  version :latest
  sha256 :no_check

  url "https://raw.githubusercontent.com/maxwelllokshin1/pixel-edit/master/dist/Pixel%20Edit%20for%20Mac.zip"
  name "Pixel Edit"
  desc "Pixel art editor with layers, animation and matching colors"
  homepage "https://github.com/maxwelllokshin1/pixel-edit"

  depends_on macos: :big_sur

  app "Pixel Edit.app"

  zap trash: "~/Library/Application Support/Pixel Edit"

  caveats <<~EOS
    macOS blocks Pixel Edit the first time because it is not registered with Apple.
    Try to open it once, then go to System Settings > Privacy & Security
    and click Open Anyway.
  EOS
end
