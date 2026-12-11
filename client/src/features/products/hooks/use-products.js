import { useEffect, useState } from "react";
import { getProducts } from "../api/products-api";

export function useProducts(query = "") {
  const [products, setProducts] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadedQuery, setLoadedQuery] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    const controller = new AbortController();

    async function loadProducts() {
      try {
        const data = await getProducts({ signal: controller.signal, query });
        setProducts(data);
        setError(null);
      } catch (requestError) {
        if (requestError.name !== "AbortError") {
          setError(requestError.message);
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
          setLoadedQuery(query);
        }
      }
    }

    loadProducts();

    return () => controller.abort();
  }, [query]);

  return { products, isLoading: isLoading || loadedQuery !== query, error };
}
