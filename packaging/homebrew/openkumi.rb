# OpenKumi's cask, for the tap jcmartinezdev/homebrew-openkumi (as Casks/openkumi.rb).
# Install: brew install --cask jcmartinezdev/openkumi/openkumi
#
# The release workflow copies this file to the tap after every release, putting in that
# release's version and the checksum of its .dmg (packaging/render.sh). Everything else is
# taken from here as it is, so change the cask here, not in the tap.
cask "openkumi" do
  version "0.0.18"
  sha256 "23585c666aedbbae5c53fab5f78e4d40a5b3550fbeeca9916c2f6259b86b016e"

  url "https://github.com/jcmartinezdev/openkumi/releases/download/v#{version}/OpenKumi-mac-arm64.dmg"
  name "OpenKumi"
  desc "Desktop app for a crew of AI bots that live on your computer"
  homepage "https://openkumi.ai/"

  livecheck do
    url :url
    strategy :github_latest
  end

  # The app updates itself (Settings › About), so `brew upgrade` leaves it alone unless --greedy.
  auto_updates true
  depends_on arch: :arm64
  depends_on macos: :ventura

  app "OpenKumi.app"

  # ~/.openkumi is left out on purpose: it holds every bot, conversation and file, and a server
  # installed on its own (openkumi.ai/install.sh) runs from it too.
  zap trash: [
    "~/Library/Application Support/Open Bot",
    "~/Library/Application Support/OpenKumi",
    "~/Library/Caches/ai.openkumi.desktop",
    "~/Library/Caches/ai.openkumi.desktop.ShipIt",
    "~/Library/Caches/openkumi-updater",
    "~/Library/HTTPStorages/ai.openkumi.desktop",
    "~/Library/Preferences/ai.openkumi.desktop.plist",
    "~/Library/Saved Application State/ai.openkumi.desktop.savedState",
  ]
end
