function mountRoleEvent(host, role, key, title, edit, focusPath) {
  const path = "Data.value";
  mountEventCard(host, {
    name: (role.ModelName || "人物外观") + " · " + title,
    title, path, role, focusPath, edit,
    rows: [{ r: role, root: path, steps: key, title, group: "role" }],
  });
}
