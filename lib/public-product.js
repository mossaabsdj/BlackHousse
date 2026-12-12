export const publicProductInclude = {
  optionGroups: {
    orderBy: { sortOrder: "asc" },
    include: {
      group: { include: { options: { where: { isActive: true }, orderBy: { sortOrder: "asc" } } } },
    },
  },
};

export const toPublicProduct = (p) => ({
  id: p.id,
  name: p.name,
  description: p.description ?? "",
  price: p.price,
  image: p.imageUrl,
  categoryId: p.categoryId,
  available: p.available,
  optionGroups: p.optionGroups
    .map(({ group: g }) => {
      const single = g.selection === "SINGLE";
      return {
        id: g.id,
        name: g.name,
        type: single ? "single" : "multiple",
        required: g.required,
        min: single ? (g.required ? 1 : 0) : Math.max(g.minSelect, g.required ? 1 : 0),
        max: single ? 1 : g.maxSelect, // null = unlimited
        options: g.options.map((o) => ({ id: o.id, name: o.name, price: o.price, available: o.available })),
      };
    })
    .filter((g) => g.options.length > 0),
});
