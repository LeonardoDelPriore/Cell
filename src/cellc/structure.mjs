import { randomUUID } from "node:crypto";
import { serialize } from "node:v8";
import { isStream, anomaliesOf, treeData, typed, withAnomalies, wrappedTree } from "./numbers.mjs";

// The bootstrap measures a complete, self-contained machine representation.
// undefined is internal absence. A stored NULL has its own representation.
export const sizeOf = value => String(value === undefined ? 0 : serialize(value).byteLength);

function branch(value) {
  const data = treeData(value);
  return data !== null && typeof data === "object" && data.type!=="cell-fifo" && !typed(data) ? data : null;
}

export function lookup(root,keys) {
  for (const key of keys) {
    const data = branch(root);
    if (!data || !Object.prototype.propertyIsEnumerable.call(data,key)) return undefined;
    root = data[key];
  }
  return root;
}

function rewrap(original,data) {
  return wrappedTree(original) || isStream(original) ? {...original,data} : data;
}

// Copy only the edited path. Deleting an array entry turns the remaining
// indices into dictionary keys so JSON transport cannot fill holes with NULL.
export function replaceBranch(root,keys,value) {
  const parents = [];
  for (const key of keys) {
    parents.push(root);
    root = lookup(root,[key]);
  }
  for (let i=keys.length-1;i>=0;i--) {
    const node = branch(parents[i]);
    const key = keys[i];
    let copy;
    if (value === undefined) {
      copy = {...node};
      delete copy[key];
    } else if (Array.isArray(node) && /^(0|[1-9]\d*)$/.test(key) && Number(key) <= node.length) {
      copy = node.slice();
      copy[key] = value;
    } else copy = {...node,[key]:value};
    value = rewrap(parents[i],copy);
  }
  return value;
}

export function mergeTrees(destination,source,origin) {
  const frames = [];
  const path = [];
  function merge(left,right) {
    if (left === undefined) return right;
    const incoming = branch(right);
    if (!incoming || left === right) return left;
    const current = branch(left);
    if (!current) {
      if (!Object.keys(incoming).length) return left;
      frames.push({event:randomUUID(),code:"MERGE_REPLACEMENT",operation:"MERGE",
        ...origin,path:[...path],previous:left});
      return right;
    }
    let copy;
    for (const [key,value] of Object.entries(incoming)) {
      const old = lookup(current,[key]);
      path.push(key);
      const next = merge(old,value);
      path.pop();
      if (next === old) continue;
      copy ??= {...current};
      Object.defineProperty(copy,key,{value:next,enumerable:true,configurable:true,writable:true});
    }
    return copy ? rewrap(left,copy) : left;
  }
  const merged = merge(destination,source);
  if (!frames.length) return merged;
  const stack = Object.fromEntries(frames.reverse().map((entry,i)=>[i+1,entry]));
  return withAnomalies(treeData(merged),stack,anomaliesOf(merged));
}
