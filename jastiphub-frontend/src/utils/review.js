export function reviewStatus({ trip, eligible, reviewed, reason }) {
  if (reviewed)
    return { label: 'Ulasan sudah dikirim', description: 'Terima kasih sudah berbagi pengalaman.' };
  if (eligible)
    return {
      label: 'Siap diberi ulasan',
      description: 'Trip selesai. Kamu sudah bisa memberi ulasan.',
    };
  if (reason === 'Ulasan tersedia setelah trip selesai.' && trip.end) {
    const opensAt = new Date(`${trip.end}T00:00:00Z`);
    if (!Number.isNaN(opensAt.getTime())) {
      opensAt.setUTCDate(opensAt.getUTCDate() + 1);
      const date = opensAt.toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      });
      return {
        label: `Bisa beri ulasan mulai ${date}`,
        description: 'Ulasan dibuka setelah trip selesai, mulai pukul 00.00 WIB.',
      };
    }
  }
  return { label: reason || 'Ulasan belum tersedia', description: '' };
}
