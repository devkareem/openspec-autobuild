export const addForm = () => `
      <form class="add" method="post" action="/things">
        <label>What do you need? <input name="name" maxlength="60" required autofocus></label>
        <button>Add</button>
      </form>`;

/** The thing that a person wrote into this form, or what is missing. */
export function thingFrom(form) {
  const name = (form.get('name') ?? '').trim();
  if (!name) return { missing: 'Write what you want to pack, and press "Add" again.' };
  return { thing: { name } };
}
