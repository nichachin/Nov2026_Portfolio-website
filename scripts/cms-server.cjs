#!/usr/bin/env node
/*
 * Local /admin helper (`npm run cms`): the stock decap-server, with a bigger
 * upload allowance.
 *
 * When you save an entry, every new image/GIF/video added to it travels in that
 * one request (as base64, ~1.33× the file size). decap-server caps a request at
 * 50 MB, so saving a project with lots of new pictures failed with
 * "Failed to persist entry: Unexpected token '<' … is not valid JSON".
 * Its limit isn't configurable, so we raise it here before it starts.
 * Only affects local editing — the online /admin saves through GitHub instead.
 *
 * It also hides macOS "._name" files. The project lives on an exFAT drive, where
 * macOS writes a hidden "._" twin (binary metadata) next to every file it touches.
 * decap-server listed those as entries, e.g. content/projects/._fieldwork.json,
 * and /admin broke with "Unexpected token … is not valid JSON". They're never
 * content (and .gitignore already skips them), so the server never sees them.
 */
const express = require('express');
const fs = require('fs');

const LIMIT = '1gb';
const json = express.json;
express.json = (options = {}) => json({ ...options, limit: LIMIT });

const isAppleDouble = (entry) => String(typeof entry === 'string' ? entry : entry?.name).startsWith('._');
const readdir = fs.promises.readdir;
fs.promises.readdir = async (...args) => (await readdir.apply(fs.promises, args)).filter((e) => !isAppleDouble(e));

require('@decap/cli/dev')
  .runDevServer()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
