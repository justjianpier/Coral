export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function positiveId(value) {
  if (typeof value !== "string" && typeof value !== "number") {
    throw new HttpError(400, "Invalid ID.");
  }
  const id = Number(value);
  if (value === "" || !Number.isSafeInteger(id) || id < 1 || id > 2147483647) {
    throw new HttpError(400, "Invalid ID.");
  }
  return id;
}

export function validatePrice(value, label = "Price") {
  const price = Number(value);
  if (
    (typeof value !== "number" && typeof value !== "string") ||
    value === "" ||
    !Number.isFinite(price) ||
    price <= 0 ||
    price > 9999999999.99 ||
    Math.abs(price * 100 - Math.round(price * 100)) > 0.00001
  ) {
    throw new HttpError(400, `${label} must be a positive amount with at most two decimals.`);
  }
  return price;
}

export function validateProduct(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new HttpError(400, "A product object is required.");
  }
  const {
    name,
    description = "",
    basePrice,
    categoryId,
    brandId = null,
    imageUrl,
    isActive = true,
    variants,
  } = body;
  if (typeof name !== "string" || !name.trim() || name.trim().length > 180) {
    throw new HttpError(400, "Product name must contain 1–180 characters.");
  }
  if (
    typeof description !== "string" ||
    typeof imageUrl !== "string" ||
    !/^https?:\/\/\S+$/i.test(imageUrl.trim())
  ) {
    throw new HttpError(
      400,
      "Description and a valid HTTP(S) image URL are required.",
    );
  }
  const price = validatePrice(basePrice);
  if (
    typeof isActive !== "boolean" ||
    !Array.isArray(variants) ||
    variants.length === 0
  ) {
    throw new HttpError(
      400,
      "Visibility and at least one variant are required.",
    );
  }
  const combinations = new Set();
  const skus = new Set();
  const parsedVariants = variants.map((variant) => {
    if (!variant || typeof variant !== "object" || Array.isArray(variant)) {
      throw new HttpError(400, "Invalid variant.");
    }
    const sizeId = positiveId(variant.sizeId);
    const colorId = positiveId(variant.colorId);
    const sku = variant.sku;
    if (
      typeof sku !== "string" ||
      !sku.trim() ||
      sku.trim().length > 80 ||
      !Number.isInteger(variant.stock) ||
      variant.stock < 0 ||
      variant.stock > 2147483647
    ) {
      throw new HttpError(
        400,
        "Each variant needs a unique SKU and nonnegative integer stock.",
      );
    }
    const combination = `${sizeId}:${colorId}`;
    if (combinations.has(combination) || skus.has(sku.trim())) {
      throw new HttpError(409, "Duplicate SKU or size/color combination.");
    }
    combinations.add(combination);
    skus.add(sku.trim());
    return {
      sizeId, colorId, sku: sku.trim(), stock: variant.stock,
      ...(Object.hasOwn(variant, "price")
        ? { price: variant.price === null ? null : validatePrice(variant.price, "Variant price") }
        : {}),
    };
  });
  return {
    name: name.trim(),
    description,
    basePrice: price,
    categoryId: positiveId(categoryId),
    brandId: brandId == null ? null : positiveId(brandId),
    imageUrl: imageUrl.trim(),
    isActive,
    variants: parsedVariants,
  };
}
