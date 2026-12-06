#!/usr/bin/env ruby
# frozen_string_literal: true
#
# Copyright (c) 2006-2026 Wade Alcorn - wade@bindshell.net
# Browser Exploitation Framework (BeEF) - https://beefproject.com
# See the file 'doc/COPYING' for copying permission
#
# Security77 No Escape - environment preflight check.
#
# Runs on PLAIN stdlib (no bundler, no project gems) so it works even in a
# broken/empty environment. It reports exactly what is missing to boot the
# server cleanly and prints the precise commands to fix it.
#
#   ruby tools/security77_preflight.rb
#
require 'rbconfig'

PROJECT = 'Security77 No Escape'
MIN_RUBY = '3.0'

# gems required by core/loader.rb at boot (default + forced optional groups)
BOOT_GEMS = %w[
  eventmachine thin rack sinatra rack-protection em-websocket uglifier
  execjs ansi term-ansicolor json otr-activerecord activerecord sqlite3
  parseconfig erubis mime-types rubyzip msgpack xmlrpc maxmind-db
].freeze

green = "\e[32m"; red = "\e[31m"; yellow = "\e[33m"; dim = "\e[2m"; bold = "\e[1m"; reset = "\e[0m"
ok  = ->(m) { puts "  #{green}✓#{reset} #{m}" }
bad = ->(m) { puts "  #{red}✗#{reset} #{m}" }
warn = ->(m) { puts "  #{yellow}!#{reset} #{m}" }

problems = []

puts
puts "#{bold}#{PROJECT} — environment preflight#{reset}"
puts "#{dim}(static checks only; does not boot the server)#{reset}"
puts

# --- Ruby version ---------------------------------------------------------
puts "#{bold}Ruby#{reset}"
pinned = File.exist?('.ruby-version') ? File.read('.ruby-version').strip : nil
if Gem::Version.new(RUBY_VERSION) >= Gem::Version.new(MIN_RUBY)
  ok.call "Ruby #{RUBY_VERSION} (minimum #{MIN_RUBY})"
else
  bad.call "Ruby #{RUBY_VERSION} is too old (need >= #{MIN_RUBY})"
  problems << "Install Ruby >= #{pinned || MIN_RUBY} (project pins #{pinned || 'n/a'})."
end
if pinned && pinned != RUBY_VERSION
  warn.call "project pins #{pinned} in .ruby-version (you have #{RUBY_VERSION})"
end

# --- native build toolchain (needed to compile sqlite3/eventmachine) ------
puts "#{bold}Native build toolchain#{reset}"
hdr = File.join(RbConfig::CONFIG['rubyhdrdir'].to_s, 'ruby.h')
if File.exist?(hdr)
  ok.call "Ruby development headers present"
else
  bad.call "Ruby development headers missing (no ruby.h) — native gems cannot compile"
  problems << "Install Ruby dev headers + build tools (e.g. ruby-dev build-essential)."
end
cc = %w[gcc cc clang].any? { |c| system("command -v #{c} > /dev/null 2>&1") }
cc ? ok.call('C compiler found') : (bad.call('no C compiler (gcc/clang) found') || problems << 'Install a C compiler (build-essential).')

# --- external programs ----------------------------------------------------
puts "#{bold}External programs#{reset}"
{
  'node'    => ['node -v',      'Node.js (JavaScript minification)', 'nodejs'],
  'sqlite3' => ['sqlite3 -version', 'SQLite 3', 'sqlite3 libsqlite3-dev']
}.each do |cmd, (probe, label, pkg)|
  if system("command -v #{cmd} > /dev/null 2>&1")
    ver = `#{probe} 2>/dev/null`.strip.split("\n").first
    ok.call "#{label}#{ver && !ver.empty? ? " (#{ver})" : ''}"
  else
    bad.call "#{label} not found"
    problems << "Install #{label} (package: #{pkg})."
  end
end

# --- gems (checked without bundler) ---------------------------------------
puts "#{bold}Ruby gems (boot dependencies)#{reset}"
missing_gems = []
BOOT_GEMS.each do |g|
  begin
    Gem::Specification.find_by_name(g)
  rescue Gem::MissingSpecError, StandardError
    missing_gems << g
  end
end
if missing_gems.empty?
  ok.call "all #{BOOT_GEMS.size} boot gems are installed"
else
  bad.call "#{missing_gems.size} missing: #{missing_gems.join(', ')}"
  problems << 'Install Ruby gems:  bundle install'
end

# bundler itself
if system('command -v bundle > /dev/null 2>&1')
  ok.call 'Bundler available'
else
  bad.call 'Bundler not installed'
  problems << 'Install Bundler:  gem install bundler'
end

# --- verdict --------------------------------------------------------------
puts
if problems.empty?
  puts "#{green}#{bold}READY#{reset} — environment looks good. Start the server with:  #{bold}./beef#{reset}"
  exit 0
end

puts "#{red}#{bold}NOT READY#{reset} — #{problems.size} item(s) to resolve:"
problems.uniq.each { |p| puts "   - #{p}" }
puts
puts "#{bold}Quick fix (Debian/Ubuntu/Kali):#{reset}"
puts <<~SH
   sudo apt-get update
   sudo apt-get install -y build-essential ruby-dev libsqlite3-dev sqlite3 \\
       libssl-dev libyaml-dev libffi-dev zlib1g-dev libcurl4-openssl-dev nodejs
   gem install bundler
   bundle install
   ./beef
SH
puts
puts "#{bold}Or run fully isolated with Docker (no host deps):#{reset}"
puts <<~SH
   docker build -t security77 .
   docker run -it --rm -p 3000:3000 -p 6789:6789 -p 61985:61985 security77
SH
puts
puts "#{dim}Then open the panel at http://127.0.0.1:3000/ui/panel#{reset}"
exit 1
