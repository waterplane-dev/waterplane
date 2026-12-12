#!/usr/bin/env bash
# Prints the build number every iPhone/watch xcodebuild uses: UTC yymmddHHMM, e.g. 2612081530.
# Pass it as CURRENT_PROJECT_VERSION=<n> (a command-line override reaches every target at once,
# so a watch app and its iPhone shell always match). Owner rule 2026-12-08: every build gets a
# new number, so the installed build is identifiable. tools/xcodebuildnumber.test.mjs fails a
# tracked script that builds, tests or archives without it.
date -u +%y%m%d%H%M
