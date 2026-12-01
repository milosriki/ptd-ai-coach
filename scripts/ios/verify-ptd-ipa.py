#!/usr/bin/env python3
"""Verify the signed standalone iOS export and its four embedded native companions."""
import json
import plistlib
import re
import subprocess
import sys
import tempfile
from pathlib import Path

APP = "ai.ptdcoach.app"
GROUP = "group.ai.ptdcoach.app"
BUNDLES = {
    ".": APP,
    "PlugIns/OpenGymWidgets.appex": APP + ".widgets",
    "Extensions/AnimationPacksDownloader.appex": APP + ".AnimationPacksDownloader",
    "Watch/OpenGymWatch.app": APP + ".watchkitapp",
    "Watch/OpenGymWatch.app/PlugIns/OpenGymWatchWidgets.appex": APP + ".watchkitapp.widgets",
}
# The bundles whose code uses required-reason APIs (the asset pack downloader uses none).
PRIVACY_MANIFESTS = {APP, APP + ".widgets", APP + ".watchkitapp", APP + ".watchkitapp.widgets"}


def require(condition, message):
    if not condition:
        raise SystemExit(message)


def main():
    if len(sys.argv) != 4:
        raise SystemExit("Usage: verify-ptd-ipa.py App.ipa BUILD APPLE_TEAM_ID")
    ipa, build, team = sys.argv[1:]
    require(re.fullmatch(r"[A-Z0-9]{10}", team), "Invalid Apple team ID")
    with tempfile.TemporaryDirectory(prefix="ptdcoach-ipa-") as tmp:
        subprocess.run(["ditto", "-x", "-k", ipa, tmp], check=True)
        base = Path(tmp, "Payload/App.app")
        missing = [name for name in BUNDLES if not (base / name).is_dir()]
        require(not missing, f"Missing native bundles in the exported IPA: {', '.join(missing)}")
        capacitor = json.loads((base / "capacitor.config.json").read_bytes())
        require(capacitor.get("appId") == APP, "Unexpected Capacitor app identity")
        plugins = set(capacitor.get("packageClassList", []))
        require({"PurchasesPlugin", "PushNotificationsPlugin"} <= plugins, "Missing native billing or push plugin")
        media_check = Path(__file__).resolve().parents[2] / "frontend/scripts/check-app-media.mjs"
        subprocess.run(["node", media_check, "--require-local", "--check-all-webp", base / "public"], check=True)
        version = plistlib.loads((base / "Info.plist").read_bytes())["CFBundleShortVersionString"]
        for name, bundle_id in BUNDLES.items():
            path = base / name
            info = plistlib.loads((path / "Info.plist").read_bytes())
            require(info.get("CFBundleIdentifier") == bundle_id, f"Bundle ID mismatch: {name}")
            require(str(info.get("CFBundleVersion")) == build, f"Build number mismatch: {name}")
            require(info.get("CFBundleShortVersionString") == version, f"Marketing version mismatch: {name}")
            if bundle_id == APP + ".watchkitapp":
                require(info.get("WKCompanionAppBundleIdentifier") == APP, "Incorrect watch companion identity")
            if bundle_id in PRIVACY_MANIFESTS:
                manifest = path / "PrivacyInfo.xcprivacy"
                require(manifest.is_file(), f"Missing privacy manifest: {name}")
                require(plistlib.loads(manifest.read_bytes()).get("NSPrivacyTracking") is False, f"Unreadable privacy manifest: {name}")
            subprocess.run(["codesign", "--verify", "--strict", str(path)], check=True)
            signed = subprocess.check_output(["codesign", "-d", "--entitlements", "-", "--der", str(path)], stderr=subprocess.DEVNULL)
            ent = plistlib.loads(subprocess.check_output(["derq", "query", "-x"], input=signed))
            require(ent.get("application-identifier") == f"{team}.{bundle_id}", f"Signing mismatch: {name}")
            require(GROUP in ent.get("com.apple.security.application-groups", []), f"Missing app group: {name}")
            if bundle_id in (APP, APP + ".watchkitapp"):
                require(ent.get("com.apple.developer.healthkit") is True, f"Missing HealthKit: {name}")
            if bundle_id == APP:
                require(ent.get("aps-environment") == "production", "Missing production push entitlement")
                domains = set(ent.get("com.apple.developer.associated-domains", []))
                require({"applinks:ptdcoach.ai", "applinks:my.ptdcoach.ai"} <= domains, "Missing Coach associated domains")
            print(f"{bundle_id} ({build})")
        subprocess.run(["codesign", "--verify", "--deep", "--strict", str(base)], check=True)


if __name__ == "__main__":
    main()
