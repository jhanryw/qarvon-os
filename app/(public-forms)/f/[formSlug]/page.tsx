import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getPublishedForm } from "@/lib/public-forms/repository";
import { MetaPixelScript } from "@/components/public-forms/tracking/MetaPixelScript";
import { FormRunner } from "@/components/public-forms/form/FormRunner";

export const dynamic = "force-dynamic";

export async function generateMetadata(
  props: { params: Promise<{ formSlug: string }> },
): Promise<Metadata> {
  const { formSlug } = await props.params;
  const form = (await getPublishedForm(formSlug).catch(() => null))?.config;

  if (!form) {
    return {};
  }

  return {
    title: `${form.niche} | Qarvon`,
  };
}

export default async function FormPage(props: { params: Promise<{ formSlug: string }> }) {
  const { formSlug } = await props.params;
  const form = (await getPublishedForm(formSlug).catch(() => null))?.config;

  if (!form) {
    notFound();
  }

  const pixelId = form.tracking?.metaPixelId;
  return (
    <>
      {pixelId && /^\d{8,20}$/.test(pixelId) && <MetaPixelScript pixelId={pixelId} />}
      <FormRunner form={form} />
    </>
  );
}
