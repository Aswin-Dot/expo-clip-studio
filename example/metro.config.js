// Lets the example app use the library straight from the parent folder.
const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const root = path.resolve(__dirname, '..');
const config = getDefaultConfig(__dirname);

const escape = (p) => p.replace(/[/\\^$*+?.()|[\]{}]/g, '\\$&');

config.watchFolders = [root];
// The library's own source resolves its imports from the example's
// node_modules, so there is one copy of react and react-native.
config.resolver.nodeModulesPaths = [path.resolve(__dirname, 'node_modules')];
// Hide the library's dev-only node_modules from the bundle.
config.resolver.blockList = [new RegExp(`^${escape(path.join(root, 'node_modules'))}\\/.*$`)];
config.resolver.extraNodeModules = { 'expo-clip-studio': root };

module.exports = config;
