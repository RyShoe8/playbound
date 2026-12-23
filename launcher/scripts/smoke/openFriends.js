module.exports = async function openFriends(page) {
  // Unpackaged fixtures can still exercise the original shell.
  const legacy = page.locator('#sidebar [data-view="friends"]');
  if (await legacy.isVisible()) return legacy.click();
  await page.locator('#sidebar [data-view="multiplayer"]').first().click();
  await page.locator('#view-multiplayer [data-play-view="friends"]').click();
};
