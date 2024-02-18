#!/bin/bash

export PATH=${PATH}:`go env GOPATH`/bin
echo "building on AMD64"
wails build -platform darwin/amd64 -clean
echo "Code signing details"
security find-identity -v -p codesigning
echo "Signing Package"
gon -log-level=info ./build/darwin/gon-sign.json
echo "Zipping Package"
ditto -c -k --keepParent ./build/bin/MIDI Scout.app ./midiscout-darwin-amd64.zip
echo "Cleaning up"
rm -rf ./build/bin/MIDI Scout.app
echo "building on ARM64"
wails build -platform darwin/arm64 -clean
echo "Signing Package"
gon -log-level=info -log-json ./build/darwin/gon-sign.json
echo "Zipping Package"
ditto -c -k --keepParent ./build/bin/MIDI Scout.app ./midiscout-darwin-arm64.zip
echo "Cleaning up"
rm -rf ./build/bin/MIDI Scout.app
echo "Notarizing Zip Files"
gon -log-level=info ./build/darwin/gon-notarize.json