export const addForm = () => `
      <form class="add" method="post" action="/things">
        <label>What do you need? <input name="name" maxlength="60" required autofocus></label>
        <label>How many? <input type="number" name="amount" min="1" max="99" value="1"></label>
        <button>Add</button>
      </form>`;

/** The thing that a person wrote into this form, or what is missing. */
export function thingFrom(form) {
  const name = (form.get('name') ?? '').trim();
  if (!name) return { missing: 'Write what you want to pack, and press "Add" again.' };
  const amount = Number(form.get('amount') || 1);
  if (!Number.isInteger(amount) || amount < 1 || amount > 99)
    return { missing: 'The amount is a whole number from 1 to 99.' };
  return { thing: { name, amount } };
}
