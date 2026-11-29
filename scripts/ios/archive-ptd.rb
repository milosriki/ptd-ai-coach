#!/usr/bin/env ruby
# Local standalone export only. Usage: ruby scripts/ios/archive-ptd.rb BUILD OUTPUT
# Use the Ruby environment that ships with CocoaPods (Homebrew: GEM_HOME="$(brew --prefix cocoapods)/libexec").
# Required environment: APP_MEDIA_DIR (280px WebP clips), VITE_REVENUECAT_IOS_KEY,
# PTD_APPLE_TEAM_ID, and PTD_DISTRIBUTION_SHA1 (the standalone distribution certificate).
require 'fileutils'
require 'tmpdir'
require 'xcodeproj'

build, output = ARGV
abort 'Usage: archive-ptd.rb BUILD OUTPUT' unless ARGV.size == 2 && build.match?(/\A[1-9]\d*\z/)
output = File.expand_path(output)
team = ENV.fetch('PTD_APPLE_TEAM_ID')
cert = ENV.fetch('PTD_DISTRIBUTION_SHA1')
abort 'Expected an Apple team ID and distribution certificate SHA-1.' unless team.match?(/\A[A-Z0-9]{10}\z/) && cert.match?(/\A[0-9a-f]{40}\z/i)
abort 'Expected a public iOS RevenueCat SDK key.' unless ENV.fetch('VITE_REVENUECAT_IOS_KEY').start_with?('appl_')
media = File.realpath(ENV.fetch('APP_MEDIA_DIR'))
archive = File.join(output, "PTDAICoach-#{build}.xcarchive")
export = File.join(output, "export-#{build}")
abort 'Output already contains this archive or export.' if File.exist?(archive) || File.exist?(export)
root = File.expand_path('../..', __dir__)
frontend = File.join(root, 'frontend')
source = File.join(frontend, 'ios', 'App')
derived_data = File.expand_path(ENV.fetch('PTD_XCODE_DERIVED_DATA', File.join(source, 'build', 'DerivedData')))
profiles = %w[ai.ptdcoach.app ai.ptdcoach.app.widgets ai.ptdcoach.app.watchkitapp
              ai.ptdcoach.app.watchkitapp.widgets ai.ptdcoach.app.AnimationPacksDownloader].to_h do |id|
  [id, "PTD AI Coach AppStore #{id}"]
end

FileUtils.mkdir_p(output)
Dir.mktmpdir('ptdcoach-xcode-') do |stage|
  # Keep signing settings and generated Xcode target membership out of the source checkout.
  app = File.join(stage, 'frontend', 'ios', 'App')
  ci = File.join(stage, 'frontend', 'ios', 'ci')
  FileUtils.mkdir_p([app, ci])
  Dir.chdir(frontend) do
    system({ 'VITE_PTD_COACH' => '1', 'VITE_CLIP_EXT' => 'webp', 'VITE_BUILTIN_CLIP_PX' => '280',
             'APP_MEDIA_DIR' => media }, 'npm', 'run', 'build:mobile', exception: true)
    system('node', 'scripts/check-app-media.mjs', '--require-local', '--check-all-webp', 'ios/App/App/public', exception: true)
  end
  File.symlink(File.join(frontend, 'node_modules'), File.join(stage, 'frontend', 'node_modules'))
  Dir.each_child(source) do |entry|
    next if entry == 'build'
    from = File.join(source, entry)
    to = File.join(app, entry)
    if %w[App.xcodeproj App.xcworkspace].include?(entry)
      FileUtils.cp_r(from, to)
    else
      File.symlink(from, to)
    end
  end
  %w[add-asset-downloader.rb add-watch-app.rb add-widgets.rb].each do |script|
    staged = File.join(ci, script)
    FileUtils.cp(File.join(frontend, 'ios', 'ci', script), staged)
    system(RbConfig.ruby, staged, exception: true)
  end
  project = Xcodeproj::Project.open(File.join(app, 'App.xcodeproj'))
  shipping_ids = []
  project.native_targets.each do |target|
    release = target.build_configurations.find { |c| c.name == 'Release' }
    id = release.build_settings['PRODUCT_BUNDLE_IDENTIFIER']
    next unless profiles.key?(id)
    shipping_ids << id
    release.build_settings.merge!('CURRENT_PROJECT_VERSION' => build, 'DEVELOPMENT_TEAM' => team,
                                  'CODE_SIGN_STYLE' => 'Manual', 'CODE_SIGN_IDENTITY' => cert,
                                  'PROVISIONING_PROFILE_SPECIFIER' => profiles.fetch(id))
  end
  abort 'The generated project is missing a standalone shipping target.' unless shipping_ids.sort == profiles.keys.sort
  project.save
  options = File.join(stage, 'ExportOptions.plist')
  Xcodeproj::Plist.write_to_path({ 'method' => 'app-store-connect', 'destination' => 'export',
                                   'teamID' => team, 'signingStyle' => 'manual', 'signingCertificate' => cert,
                                   'manageAppVersionAndBuildNumber' => false, 'provisioningProfiles' => profiles }, options)
  system('xcodebuild', '-workspace', File.join(app, 'App.xcworkspace'), '-scheme', 'App',
         '-configuration', 'Release', '-destination', 'generic/platform=iOS', '-derivedDataPath', derived_data,
         '-archivePath', archive, 'archive', exception: true)
  system('xcodebuild', '-exportArchive', '-archivePath', archive, '-exportPath', export, '-exportOptionsPlist', options, exception: true)
end
ipa = Dir.glob(File.join(export, '*.ipa'))
abort 'Expected exactly one exported IPA.' unless ipa.size == 1
system('python3', File.join(__dir__, 'verify-ptd-ipa.py'), ipa.first, build, team, exception: true)
