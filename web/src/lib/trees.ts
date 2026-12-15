// Evaluates the gradient-boosted trees exported by pipeline/build_models.py.
// Same walk as scikit-learn's HistGradientBoostingRegressor: numeric split "x <= threshold" goes left,
// categorical split goes left when the category's bit is set, missing values follow the stored direction.

export type Node = [feature: number, threshold: number, left: number, right: number, value: number, flags: number, bitset: number];
export interface Tree { n: Node[]; b: number[][] }
export interface ExportedModel {
  base: number;        // baseline prediction
  order: number[];     // internal column j = original column order[j] (categorical columns first)
  cats: number[][];    // categories of each categorical column, in encoder order
  trees: Tree[];
}

const LEAF = 1, MISSING_LEFT = 2, CATEGORICAL = 4;

/** Prediction for one row of features, given in the original column order. */
export function predict(model: ExportedModel, x: number[]): number {
  const xi = model.order.map((j) => x[j]);
  model.cats.forEach((cats, j) => {
    const k = cats.indexOf(xi[j]);
    xi[j] = k >= 0 ? k : NaN;          // unknown category behaves like a missing value
  });
  let out = model.base;
  for (const t of model.trees) {
    let k = 0;
    for (;;) {
      const [f, thr, left, right, val, flags, bidx] = t.n[k];
      if (flags & LEAF) { out += val; break; }
      const v = xi[f];
      if (Number.isNaN(v)) k = flags & MISSING_LEFT ? left : right;
      else if (flags & CATEGORICAL) {
        const c = v | 0;
        k = (t.b[bidx][c >> 5] >>> (c & 31)) & 1 ? left : right;
      } else k = v <= thr ? left : right;
    }
  }
  return out;
}
