import { NumberField } from "@/components/number-field";
import { Page } from "@/components/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { FieldGroup } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useChange } from "@/hooks/use-change";
import { formatNumber } from "@/lib/format";
import { $saveFeaturedPacks, $saveProduct } from "@/lib/functions/content";
import { contentQuery, gameQuery } from "@/lib/queries/content";
import type { ProductInfo } from "@/lib/server/gameTables.server";
import {
  type FeaturedPacks,
  PRODUCT_KINDS,
  type ProductTerms,
  termsOf,
} from "@sslo/content/GameContent";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useId, useState } from "react";
import { toast } from "sonner";

export const Route = createFileRoute("/_admin/shop")({ component: Shop });

const TITLES = {
  card_pack: "Card packs",
  headphones: "Headphones",
  rhythm_points: "Rhythm points",
  special: "Special",
} satisfies Record<(typeof PRODUCT_KINDS)[number], string>;

const saved = () => toast.success("Saved to the draft.");

function Shop() {
  const { products } = useSuspenseQuery(gameQuery).data;
  const { live, draft } = useSuspenseQuery(contentQuery).data;

  return (
    <Page title="Shop">
      <LimitedPacks key={JSON.stringify(draft.featuredPacks)} saved={draft.featuredPacks} />
      {PRODUCT_KINDS.map((kind) => (
        <Card key={kind}>
          <CardHeader>
            <CardTitle>{TITLES[kind]}</CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-2/5">Product</TableHead>
                  <TableHead>Price</TableHead>
                  <TableHead>On sale</TableHead>
                  <TableHead className="sm:w-24">
                    <span className="sr-only">Save</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {products
                  .filter((product) => product.kind === kind)
                  .map((product) => {
                    const original = { price: product.price, isOnSale: true };
                    const terms = termsOf(draft, product, original);
                    const published = termsOf(live, product, original);
                    return (
                      <ProductRow
                        key={`${product.code}:${terms.price}:${terms.isOnSale}`}
                        product={product}
                        saved={terms}
                        isPublished={
                          terms.price === published.price && terms.isOnSale === published.isOnSale
                        }
                      />
                    );
                  })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      ))}
    </Page>
  );
}

/** The key of this form changes with what is saved, so it always starts from there. */
function LimitedPacks({ saved: packs }: { saved: FeaturedPacks }) {
  const [values, setValues] = useState(packs);
  const save = useChange({
    change: (data: FeaturedPacks) => $saveFeaturedPacks({ data }),
    onSuccess: saved,
  });
  const field = (name: keyof FeaturedPacks) => ({
    value: values[name],
    onChange: (value: number) => setValues((current) => ({ ...current, [name]: value })),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Limited packs</CardTitle>
        <CardDescription>
          Every theme on the schedule has a pack of 10 and a single card for sale. A pack of 10
          always has at least one card of the theme and one S card.
        </CardDescription>
      </CardHeader>
      <form
        className="contents"
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate(values);
        }}
      >
        <CardContent>
          <FieldGroup className="grid sm:grid-cols-2">
            <NumberField
              label="10 cards"
              unit="diamonds"
              min={1}
              max={100_000}
              {...field("priceOfTen")}
            />
            <NumberField
              label="1 card"
              unit="diamonds"
              min={1}
              max={100_000}
              {...field("priceOfOne")}
            />
            <NumberField
              label="Single cards a player can buy"
              unit="a day"
              min={1}
              max={1_000}
              {...field("singlesPerDay")}
            />
            <NumberField
              label="Chance that a card is from the theme"
              unit="%"
              min={1}
              max={100}
              {...field("themePercent")}
            />
          </FieldGroup>
        </CardContent>
        <CardFooter>
          <Button type="submit" disabled={save.isPending}>
            Save to draft
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}

function ProductRow({
  product,
  saved: terms,
  isPublished,
}: {
  product: ProductInfo;
  saved: ProductTerms;
  isPublished: boolean;
}) {
  const formId = useId();
  const [price, setPrice] = useState(terms.price);
  const [isOnSale, setIsOnSale] = useState(terms.isOnSale);
  const save = useChange({
    change: () =>
      $saveProduct({
        data: {
          product: { kind: product.kind, code: product.code },
          terms: { price, isOnSale },
        },
      }),
    onSuccess: saved,
  });
  const isChanged = price !== terms.price || isOnSale !== terms.isOnSale;

  return (
    <TableRow>
      <TableCell className="max-sm:whitespace-normal">
        <span className="font-medium">{product.name}</span>{" "}
        {!isPublished && <Badge variant="outline">Not published</Badge>}
      </TableCell>
      <TableCell>
        <div className="flex gap-x-2 max-sm:flex-col sm:items-center">
          <Input
            form={formId}
            type="number"
            inputMode="numeric"
            aria-label={`Price of ${product.name}`}
            className="w-24"
            required
            min={1}
            max={10_000_000}
            value={Number.isNaN(price) ? "" : price}
            onChange={(event) => setPrice(event.target.valueAsNumber)}
          />
          <span className="text-muted-foreground max-sm:whitespace-normal">
            {product.currency}
            {price !== product.price && `, originally ${formatNumber(product.price)}`}
          </span>
        </div>
      </TableCell>
      <TableCell>
        <Switch
          aria-label={`${product.name} is on sale`}
          checked={isOnSale}
          onCheckedChange={setIsOnSale}
        />
      </TableCell>
      <TableCell className="text-right">
        <form
          id={formId}
          onSubmit={(event) => {
            event.preventDefault();
            save.mutate(undefined);
          }}
        >
          <Button
            type="submit"
            variant="outline"
            disabled={save.isPending}
            className={isChanged ? undefined : "invisible max-sm:hidden"}
          >
            Save
          </Button>
        </form>
      </TableCell>
    </TableRow>
  );
}
