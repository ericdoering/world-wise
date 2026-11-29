import Image from "next/image";
import Link from "next/link";
import { client } from "../../client";
import { notFound } from "next/navigation";

type Country = {
  _id: string;
  _rev: string;
  _type: string;
  _createdAt: string;
  _updatedAt: string;
  name: string;
  slug: string | null;
  continent: string | null;
  region: string | null;
  capital: string | null;
  population: number | null;
  countryImageUrl: string | null;
  flagUrl: string | null;
  currency: {
    code: string | null;
    name: string | null;
    symbol: string | null;
  } | null;
  officialLanguages: string[];
};

export default async function CountryPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  const country = await client.fetch<Country | null>(
    `*[_type == "country" && slug.current == $slug][0] {
      _id, _rev, _type, _createdAt, _updatedAt,
      name,
      "slug": slug.current,
      continent,
      population,
      region,
      capital,
      "countryImageUrl": countryImage.asset->url,
      "flagUrl": flagImage.asset->url,
      currency { code, name, symbol },
      officialLanguages
    }`,
    { slug },
  );

  if (!country) {
    notFound();
  }

  return (
    <main className="min-h-screen bg-slate-950 px-6 py-16 text-white">
      <div className="mx-auto max-w-3xl">
        <Link
          href="/countries"
          className="mb-8 inline-block text-emerald-400 hover:text-emerald-300"
        >
          ← Back to Countries
        </Link>

        <h1 className="mb-6 text-5xl font-bold">{country.name}</h1>

        <div className="flex flex-wrap items-center gap-6">
          {country.countryImageUrl && (
            <Image
              src={country.countryImageUrl}
              alt={`${country.name} country image`}
              width={240}
              height={180}
              className="rounded-sm object-cover"
            />
          )}

          {country.flagUrl && (
            <Image
              src={country.flagUrl}
              alt={`${country.name} flag`}
              width={150}
              height={100}
              className="rounded-sm object-cover"
            />
          )}
        </div>

        <dl className="mt-10 grid gap-x-8 gap-y-5 border-t border-slate-700 pt-8 sm:grid-cols-2 capitalize">
          <div>
            <dt className="text-sm text-slate-400">Capital</dt>
            <dd className="mt-1 text-lg">{country.capital ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-sm text-slate-400">Continent</dt>
            <dd className="mt-1 text-lg">{country.continent ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-sm text-slate-400">Population</dt>
            <dd className="mt-1 text-lg">
              {country.population?.toLocaleString("en-US") ?? "—"}
            </dd>
          </div>
          <div>
            <dt className="text-sm text-slate-400">Region</dt>
            <dd className="mt-1 text-lg">{country.region ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-sm text-slate-400">Official languages</dt>
            <dd className="mt-1 text-lg">
              {country.officialLanguages.length > 0
                ? country.officialLanguages.join(", ")
                : "—"}
            </dd>
          </div>
          <div>
            <dt className="text-sm text-slate-400">Currency</dt>
            <dd className="mt-1 text-lg">
              {country.currency?.name ?? "—"} ({country.currency?.code ?? "—"})
              {country.currency?.symbol && ` · ${country.currency.symbol}`}
            </dd>
          </div>
        </dl>
      </div>
    </main>
  );
}
