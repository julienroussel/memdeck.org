import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect, useState } from "react";
import { MemoryRouter, useLocation, useNavigate } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { tryHandler, useSuggestionDeepLink } from "./use-suggestion-deep-link";

type Fruit = "apple" | "banana";
const isFruit = (value: unknown): value is Fruit =>
  value === "apple" || value === "banana";
const isBanana = (value: unknown): value is "banana" => value === "banana";

type Options = Parameters<typeof useSuggestionDeepLink>[0];

function DeepLinkProbe({
  options,
  goTo,
  onPending,
}: {
  options: Options;
  goTo?: string;
  onPending?: (pending: boolean) => void;
}) {
  const pending = useSuggestionDeepLink(options);
  // Every render, so a test sees the transient `true` before the strip.
  onPending?.(pending);
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <output data-testid="loc">{`${pathname}${search}`}</output>
      {goTo !== undefined && (
        <button onClick={() => navigate(goTo)} type="button">
          go
        </button>
      )}
    </>
  );
}

// One commit after the Router, as in the app: a navigate() from a co-mounted
// child fires before the Router's history listener is attached and is lost.
function DeferredMount({
  options,
  goTo,
  onPending,
}: {
  options: Options;
  goTo?: string;
  onPending?: (pending: boolean) => void;
}) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);
  return mounted ? (
    <DeepLinkProbe goTo={goTo} onPending={onPending} options={options} />
  ) : null;
}

function renderDeepLink(
  initialEntry: string,
  options: Options,
  goTo?: string,
  onPending?: (pending: boolean) => void
) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <DeferredMount goTo={goTo} onPending={onPending} options={options} />
    </MemoryRouter>
  );
}

const currentLocation = () => screen.getByTestId("loc").textContent;

describe("useSuggestionDeepLink", () => {
  it("applies a valid try token via its handler and strips it from the URL", async () => {
    const apply = vi.fn();
    renderDeepLink("/flashcard/?try=apple", {
      tryHandlers: [tryHandler(isFruit, apply)],
    });

    await waitFor(() => expect(currentLocation()).toBe("/flashcard/"));
    expect(apply).toHaveBeenCalledTimes(1);
    expect(apply).toHaveBeenCalledWith("apple");
  });

  it("ignores an invalid try token but still strips the param", async () => {
    const apply = vi.fn();
    renderDeepLink("/flashcard/?try=garbage", {
      tryHandlers: [tryHandler(isFruit, apply)],
    });

    await waitFor(() => expect(currentLocation()).toBe("/flashcard/"));
    expect(apply).not.toHaveBeenCalled();
  });

  it("applies the first matching handler and skips the rest", async () => {
    // Overlapping guards, so the loop's `break` is exercised.
    const applyFruit = vi.fn();
    const applyBanana = vi.fn();
    renderDeepLink("/distance/?try=banana", {
      tryHandlers: [
        tryHandler(isFruit, applyFruit),
        tryHandler(isBanana, applyBanana),
      ],
    });

    await waitFor(() => expect(currentLocation()).toBe("/distance/"));
    expect(applyFruit).toHaveBeenCalledWith("banana");
    expect(applyBanana).not.toHaveBeenCalled();
  });

  it("invokes onTimed for ?timed=1 and strips the param", async () => {
    const onTimed = vi.fn();
    renderDeepLink("/acaan/?timed=1", { onTimed });

    await waitFor(() => expect(currentLocation()).toBe("/acaan/"));
    expect(onTimed).toHaveBeenCalledTimes(1);
  });

  it("does not invoke onTimed for a non-enabling timed value but still strips it", async () => {
    const onTimed = vi.fn();
    renderDeepLink("/acaan/?timed=0", { onTimed });

    await waitFor(() => expect(currentLocation()).toBe("/acaan/"));
    expect(onTimed).not.toHaveBeenCalled();
  });

  it("applies both try and timed when present together", async () => {
    const apply = vi.fn();
    const onTimed = vi.fn();
    renderDeepLink("/flashcard/?try=apple&timed=1", {
      onTimed,
      tryHandlers: [tryHandler(isFruit, apply)],
    });

    await waitFor(() => expect(currentLocation()).toBe("/flashcard/"));
    expect(apply).toHaveBeenCalledWith("apple");
    expect(onTimed).toHaveBeenCalledTimes(1);
  });

  it("does nothing and leaves the URL untouched when no params are present", async () => {
    const apply = vi.fn();
    const onTimed = vi.fn();
    renderDeepLink("/flashcard/", {
      onTimed,
      tryHandlers: [tryHandler(isFruit, apply)],
    });

    await screen.findByTestId("loc");
    expect(currentLocation()).toBe("/flashcard/");
    expect(apply).not.toHaveBeenCalled();
    expect(onTimed).not.toHaveBeenCalled();
  });

  it("strips a try param gracefully on a page that registers no try handlers", async () => {
    const onTimed = vi.fn();
    renderDeepLink("/acaan/?try=apple", { onTimed });

    await waitFor(() => expect(currentLocation()).toBe("/acaan/"));
    expect(onTimed).not.toHaveBeenCalled();
  });

  it("re-applies a later param-bearing navigation once the prior param was stripped (once-per-appearance)", async () => {
    const apply = vi.fn();
    renderDeepLink(
      "/flashcard/?try=apple",
      { tryHandlers: [tryHandler(isFruit, apply)] },
      "/flashcard/?try=banana"
    );

    await waitFor(() => expect(apply).toHaveBeenNthCalledWith(1, "apple"));
    await waitFor(() => expect(currentLocation()).toBe("/flashcard/"));

    // The URL ends bare either way, so only the 2nd apply call shows a re-apply.
    await userEvent.click(screen.getByRole("button", { name: "go" }));
    await waitFor(() => expect(apply).toHaveBeenNthCalledWith(2, "banana"));
    expect(apply).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(currentLocation()).toBe("/flashcard/"));
  });

  it("reports pending=true while a try param is on the URL, then false once stripped", async () => {
    const pendings: boolean[] = [];
    const record = (pending: boolean) => pendings.push(pending);
    renderDeepLink(
      "/flashcard/?try=apple",
      { tryHandlers: [tryHandler(isFruit, vi.fn())] },
      undefined,
      record
    );

    await waitFor(() => expect(currentLocation()).toBe("/flashcard/"));
    expect(pendings[0]).toBe(true);
    expect(pendings.at(-1)).toBe(false);
  });

  it("reports pending=true for a ?timed=1 link, then false once stripped", async () => {
    const pendings: boolean[] = [];
    const record = (pending: boolean) => pendings.push(pending);
    renderDeepLink("/acaan/?timed=1", { onTimed: vi.fn() }, undefined, record);

    await waitFor(() => expect(currentLocation()).toBe("/acaan/"));
    expect(pendings[0]).toBe(true);
    expect(pendings.at(-1)).toBe(false);
  });

  it("reports pending=false throughout when no deep-link params are present", async () => {
    const pendings: boolean[] = [];
    const record = (pending: boolean) => pendings.push(pending);
    renderDeepLink(
      "/flashcard/",
      { tryHandlers: [tryHandler(isFruit, vi.fn())] },
      undefined,
      record
    );

    await screen.findByTestId("loc");
    expect(pendings.length).toBeGreaterThan(0);
    expect(pendings.every((pending) => pending === false)).toBe(true);
  });
});
