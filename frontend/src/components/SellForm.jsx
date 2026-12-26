'use client';

// CONCEPT: Form validation, File upload (browser side)
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { clientApi } from '@/lib/clientApi';
import { toRupeeText } from '@/lib/money';
import { CATEGORIES, CONDITIONS } from '@/lib/options';
import { ListingSchema } from '@/lib/schemas';
import { shrinkImage } from '@/lib/shrinkImage';
import { useForm } from '@/lib/useForm';
import Field from './Field';
import styles from './Form.module.css';

const EMPTY = { title: '', description: '', category: '', condition: '', price: '', imageIds: [] };
const fromListing = (l) => ({
  title: l.title, description: l.description, category: l.category, condition: l.condition,
  price: toRupeeText(l.pricePaise), imageIds: l.images.map((image) => image.id),
});

const Options = ({ items }) => (
  <>
    <option value="" disabled>Choose…</option>
    {Object.entries(items).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
  </>
);

export default function SellForm({ listing }) {
  const router = useRouter();
  const [uploading, setUploading] = useState(false);
  const [photoError, setPhotoError] = useState('');
  const form = useForm(ListingSchema, listing ? fromListing(listing) : EMPTY);
  const { imageIds } = form.values;

  async function addPhotos(event) {
    const files = [...event.target.files].slice(0, 3 - imageIds.length);
    event.target.value = ''; // the same photo can be chosen again
    setPhotoError('');
    setUploading(true);
    const added = [];
    try {
      for (const file of files) {
        const body = new FormData();
        body.append('image', await shrinkImage(file), 'photo.jpg');
        added.push((await clientApi('/images', { method: 'POST', body })).id);
      }
    } catch (err) {
      setPhotoError(err.message);
    }
    if (added.length) form.setValue('imageIds', [...imageIds, ...added]);
    setUploading(false);
  }

  const submit = form.handleSubmit(async ({ price, ...data }) => {
    try {
      const saved = await clientApi(listing ? `/listings/${listing.id}` : '/listings', {
        method: listing ? 'PATCH' : 'POST', body: { ...data, pricePaise: price },
      });
      router.push(`/listings/${saved.id}`);
      router.refresh();
    } catch (err) {
      if (err.fields?.pricePaise) err.fields.price = err.fields.pricePaise; // the field has another name here
      throw err;
    }
  });

  return (
    <form ref={form.formRef} onSubmit={submit} noValidate className={`card ${styles.form}`}>
      <h1>{listing ? 'Edit your listing' : 'Sell something'}</h1>
      {form.formError && <p role="alert" className="alert">{form.formError}</p>}
      <Field name="title" label="Title" error={form.errors.title}><input {...form.field('title')} maxLength={80} /></Field>
      <Field name="description" label="Description" error={form.errors.description}>
        <textarea {...form.field('description')} rows={5} maxLength={1000} />
      </Field>
      <div className={styles.row}>
        <Field name="category" label="Category" error={form.errors.category}><select {...form.field('category')}><Options items={CATEGORIES} /></select></Field>
        <Field name="condition" label="Condition" error={form.errors.condition}><select {...form.field('condition')}><Options items={CONDITIONS} /></select></Field>
        <Field name="price" label="Price (₹)" error={form.errors.price}><input {...form.field('price')} inputMode="decimal" /></Field>
      </div>
      <Field name="imageIds" label="Photos (1 to 3)" error={photoError || form.errors.imageIds}>
        <input id="imageIds" name="imageIds" type="file" multiple accept="image/jpeg,image/png,image/webp" onChange={addPhotos}
          disabled={uploading || imageIds.length >= 3} aria-invalid={Boolean(form.errors.imageIds)} aria-describedby={photoError || form.errors.imageIds ? 'imageIds-error' : undefined} />
      </Field>
      {imageIds.length > 0 && (
        <div className={styles.photos}>
          {imageIds.map((id, i) => (
            <figure key={id}>
              <img src={`/api/images/${id}`} alt={`Photo ${i + 1}`} />
              <button type="button" onClick={() => form.setValue('imageIds', imageIds.filter((other) => other !== id))}>Remove</button>
            </figure>
          ))}
        </div>
      )}
      <button className="primary" disabled={form.submitting || uploading}>
        {uploading ? 'Uploading photo…' : form.submitting ? 'Saving…' : listing ? 'Save changes' : 'Publish'}
      </button>
    </form>
  );
}
