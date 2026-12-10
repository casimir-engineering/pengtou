Word vectors for the list search (closest meaning first).

`words.txt` and `vectors.i8` come from the model **potion-base-8M** by Minish Lab
(https://huggingface.co/minishlab/potion-base-8M, MIT licence): the same words and vectors,
with each vector stored as 8-bit numbers plus one scale per word (the last 4 bytes × word count
of `vectors.i8`). `server/semantic.js` reads them; nothing is fetched at run time.
