import { SELECTED_STACK_LSK } from "../constants";
import type { StackKey, StackValue } from "../types/stacks";
import { stacks } from "../types/stacks";
import { useLocalDb } from "../utils/localstorage";
import {
  handleLocalDbWriteFailed,
  reportLocalDbCorruption,
} from "../utils/localstorage-telemetry";

// `Object.hasOwn`, not `in`: `stacks` is a plain object literal, so `in`
// would accept inherited names such as "constructor" or "toString".
export const isStackKey = (key: string): key is StackKey =>
  Object.hasOwn(stacks, key);

interface RequiredStackResult {
  stack: StackValue;
  stackKey: StackKey;
  stackName: StackValue["name"];
  stackOrder: StackValue["order"];
}

type SelectedStackResult =
  | (RequiredStackResult & {
      setStackKey: (key: StackKey | "") => void;
    })
  | {
      stackKey: "";
      stack: null;
      stackOrder: null;
      stackName: null;
      setStackKey: (key: StackKey | "") => void;
    };

const isStackKeyOrEmpty = (value: unknown): value is StackKey | "" =>
  typeof value === "string" && (value === "" || isStackKey(value));

export const useSelectedStack = (): SelectedStackResult => {
  // Low-stakes value, so a corrupt one is left for the next write to overwrite
  // (unlike useStackLimits, which locks writes).
  const [selectedStackKey, setSelectedStackKey] = useLocalDb<StackKey | "">(
    SELECTED_STACK_LSK,
    "",
    isStackKeyOrEmpty,
    {
      onCorrupt: reportLocalDbCorruption,
      onWriteFailed: handleLocalDbWriteFailed,
    }
  );

  const setStackKey = (key: StackKey | ""): void => {
    setSelectedStackKey(key);
  };

  if (selectedStackKey !== "" && isStackKey(selectedStackKey)) {
    const stack = stacks[selectedStackKey];
    return {
      setStackKey,
      stack,
      stackKey: selectedStackKey,
      stackName: stack.name,
      stackOrder: stack.order,
    };
  }

  return {
    setStackKey,
    stack: null,
    stackKey: "",
    stackName: null,
    stackOrder: null,
  };
};

export const useRequiredStack = (): RequiredStackResult => {
  const result = useSelectedStack();

  if (result.stackKey === "") {
    throw new Error(
      "useRequiredStack must be used within a RequireStack-protected route"
    );
  }

  return {
    stack: result.stack,
    stackKey: result.stackKey,
    stackName: result.stackName,
    stackOrder: result.stackOrder,
  };
};
