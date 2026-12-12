//! Reads configuration JSON into [`Config`](crate::Config) keeping the path to every value, so a
//! problem names the key it is about (`classes.out`) instead of a line and column of the JSON the
//! Driver wrote, which nobody sees.

use std::fmt;

use serde::de::{self, DeserializeSeed, Deserializer, IntoDeserializer, Visitor};
use serde_json::Value;

/// One value of the configuration, and the path to it (`None` for the whole configuration).
pub(crate) struct At<'de> {
    value: &'de Value,
    path: Option<String>,
}

impl<'de> At<'de> {
    pub(crate) fn top(value: &'de Value) -> Self {
        Self { value, path: None }
    }
}

/// `parent.key`, or `key` at the top.
fn join(parent: Option<&str>, key: &str) -> String {
    match parent {
        Some(parent) => format!("{parent}.{key}"),
        None => key.to_owned(),
    }
}

/// Names as a list reads them: `` `off`, `info`, `warning`, `error` ``.
pub(crate) fn listed(names: &[&str]) -> String {
    names.iter().map(|name| format!("`{name}`")).collect::<Vec<_>>().join(", ")
}

/// The name among `candidates` that `given` most likely meant: the nearest spelling, else the one
/// name it begins (`warn` for `warning`).
fn suggestion<'a>(given: &str, candidates: &[&'a str]) -> Option<&'a str> {
    kirana_shared::nearest(given, candidates.iter().copied()).or_else(|| {
        let mut longer = candidates.iter().filter(|candidate| given.len() >= 3 && candidate.starts_with(given));
        match (longer.next(), longer.next()) {
            (Some(only), None) => Some(*only),
            _ => None,
        }
    })
}

/// What is wrong with the configuration, and where.
#[derive(Debug)]
pub(crate) struct Problem {
    path: Option<String>,
    kind: Kind,
}

#[derive(Debug)]
enum Kind {
    /// A key the object does not take, and the keys it does.
    UnknownKey(String, &'static [&'static str]),
    /// A value outside a fixed set, and the set.
    UnknownValue(String, &'static [&'static str]),
    /// A key the object needs.
    Missing(&'static str),
    Other(String),
}

impl Problem {
    fn other(message: String) -> Self {
        Self { path: None, kind: Kind::Other(message) }
    }

    /// The problem placed at `path`, unless a value inside it already placed it.
    fn at(mut self, path: &str) -> Self {
        if self.path.is_none() {
            self.path = Some(path.to_owned());
        }
        self
    }

    /// A problem `serde_json` found in a single value: a string where a number goes.
    fn json(error: serde_json::Error) -> Self {
        Self::other(error.to_string())
    }

    /// The help line: the key or value it meant, or the keys there are.
    pub(crate) fn help(&self) -> Option<String> {
        match &self.kind {
            Kind::UnknownKey(key, expected) => {
                // The Driver writes `root`; nobody configures it.
                let keys: Vec<&str> = expected.iter().copied().filter(|key| *key != "root").collect();
                Some(suggestion(key, &keys).map_or_else(|| format!("expected one of {}", listed(&keys)), did_you_mean))
            }
            Kind::UnknownValue(value, expected) => suggestion(value, expected).map(did_you_mean),
            Kind::Missing(_) | Kind::Other(_) => None,
        }
    }
}

fn did_you_mean(name: &str) -> String {
    kirana_shared::did_you_mean(name)
}

impl fmt::Display for Problem {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        let path = self.path.as_deref();
        match &self.kind {
            Kind::UnknownKey(..) => write!(formatter, "{} is not a configuration key", path.unwrap_or_default()),
            Kind::UnknownValue(value, expected) => {
                write!(formatter, "{}: `{value}` is not one of {}", path.unwrap_or_default(), listed(expected))
            }
            Kind::Missing(key) => write!(formatter, "{} is required", join(path, key)),
            Kind::Other(message) => match path {
                Some(path) => write!(formatter, "{path}: {message}"),
                None => formatter.write_str(message),
            },
        }
    }
}

impl std::error::Error for Problem {}

impl de::Error for Problem {
    fn custom<T: fmt::Display>(message: T) -> Self {
        Self::other(message.to_string())
    }

    fn unknown_field(field: &str, expected: &'static [&'static str]) -> Self {
        Self { path: None, kind: Kind::UnknownKey(field.to_owned(), expected) }
    }

    fn unknown_variant(variant: &str, expected: &'static [&'static str]) -> Self {
        Self { path: None, kind: Kind::UnknownValue(variant.to_owned(), expected) }
    }

    fn missing_field(field: &'static str) -> Self {
        Self { path: None, kind: Kind::Missing(field) }
    }
}

impl<'de> Deserializer<'de> for At<'de> {
    type Error = Problem;

    fn deserialize_any<V: Visitor<'de>>(self, visitor: V) -> Result<V::Value, Problem> {
        match self.value {
            Value::Object(entries) => {
                visitor.visit_map(Entries { entries: entries.iter(), parent: self.path, next: None })
            }
            Value::Array(items) => visitor.visit_seq(Items { items: items.iter().enumerate(), parent: self.path }),
            scalar => scalar.deserialize_any(visitor).map_err(Problem::json),
        }
    }

    fn deserialize_option<V: Visitor<'de>>(self, visitor: V) -> Result<V::Value, Problem> {
        match self.value {
            Value::Null => visitor.visit_none(),
            _ => visitor.visit_some(self),
        }
    }

    /// An object; a list is refused, which a derived struct would read as its fields in order.
    fn deserialize_struct<V: Visitor<'de>>(
        self,
        _name: &'static str,
        _fields: &'static [&'static str],
        visitor: V,
    ) -> Result<V::Value, Problem> {
        match self.value {
            Value::Array(_) => Err(de::Error::invalid_type(de::Unexpected::Seq, &visitor)),
            _ => self.deserialize_any(visitor),
        }
    }

    /// One of a fixed set of names (`"warning"`, `"react"`).
    fn deserialize_enum<V: Visitor<'de>>(
        self,
        _name: &'static str,
        variants: &'static [&'static str],
        visitor: V,
    ) -> Result<V::Value, Problem> {
        match self.value {
            Value::String(name) => visitor.visit_enum(name.as_str().into_deserializer()),
            other => Err(Problem::other(format!("expected one of {}, got {other}", listed(variants)))),
        }
    }

    serde::forward_to_deserialize_any! {
        bool i8 i16 i32 i64 i128 u8 u16 u32 u64 u128 f32 f64 char str string bytes byte_buf unit
        unit_struct newtype_struct seq tuple tuple_struct map identifier ignored_any
    }
}

/// An object's entries, each value read at its key's path.
struct Entries<'de> {
    entries: serde_json::map::Iter<'de>,
    parent: Option<String>,
    next: Option<(&'de Value, String)>,
}

impl<'de> de::MapAccess<'de> for Entries<'de> {
    type Error = Problem;

    fn next_key_seed<K: DeserializeSeed<'de>>(&mut self, seed: K) -> Result<Option<K::Value>, Problem> {
        let Some((key, value)) = self.entries.next() else { return Ok(None) };
        let path = join(self.parent.as_deref(), key);
        let read = seed.deserialize(key.as_str().into_deserializer()).map_err(|problem: Problem| problem.at(&path))?;
        self.next = Some((value, path));
        Ok(Some(read))
    }

    fn next_value_seed<S: DeserializeSeed<'de>>(&mut self, seed: S) -> Result<S::Value, Problem> {
        let (value, path) = self.next.take().expect("a key comes before its value");
        seed.deserialize(At { value, path: Some(path.clone()) }).map_err(|problem| problem.at(&path))
    }
}

/// A list's items, each read at `parent[index]`.
struct Items<'de> {
    items: std::iter::Enumerate<std::slice::Iter<'de, Value>>,
    parent: Option<String>,
}

impl<'de> de::SeqAccess<'de> for Items<'de> {
    type Error = Problem;

    fn next_element_seed<S: DeserializeSeed<'de>>(&mut self, seed: S) -> Result<Option<S::Value>, Problem> {
        let Some((index, value)) = self.items.next() else { return Ok(None) };
        let path = format!("{}[{index}]", self.parent.as_deref().unwrap_or_default());
        seed.deserialize(At { value, path: Some(path.clone()) }).map(Some).map_err(|problem| problem.at(&path))
    }
}
