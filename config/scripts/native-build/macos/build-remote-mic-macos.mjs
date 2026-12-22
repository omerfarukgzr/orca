#!/usr/bin/env node
import { buildSwiftCliHelper } from './swift-cli-helper-macos.mjs'

buildSwiftCliHelper({
  nativeDir: 'remote-mic-macos',
  executable: 'orca-remote-mic',
  argv: process.argv.slice(2)
})
