export async function openViewTools(root) {
  const trigger = root.getByRole('button', { name: 'View tools', exact: true });
  if (await trigger.getAttribute('aria-expanded') !== 'true') await trigger.click();
}

export async function clickViewTool(root, name) {
  await openViewTools(root);
  await root.getByRole('button', { name, exact: true }).click();
}
