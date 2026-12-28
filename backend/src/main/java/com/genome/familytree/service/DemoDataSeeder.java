package com.genome.familytree.service;

import com.genome.familytree.domain.Gender;
import com.genome.familytree.domain.Person;
import com.genome.familytree.domain.RelationType;
import com.genome.familytree.domain.RelationshipEdge;
import com.genome.familytree.repository.PersonRepository;
import com.genome.familytree.repository.RelationshipEdgeRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class DemoDataSeeder {

    private final PersonRepository personRepository;
    private final RelationshipEdgeRepository edgeRepository;

    public DemoDataSeeder(PersonRepository personRepository, RelationshipEdgeRepository edgeRepository) {
        this.personRepository = personRepository;
        this.edgeRepository = edgeRepository;
    }

    @Transactional
    public void clearAll() {
        edgeRepository.deleteAll();
        personRepository.deleteAll();
    }

    @Transactional
    public void resetAndSeed() {
        edgeRepository.deleteAll();
        personRepository.deleteAll();
        seedDemoFamily();
    }

    private void seedDemoFamily() {
        // Generation 0: Ancestral founders
        Person narayana = save("Narayana Rao", Gender.MALE, 1912, 1989, "Ancestral patriarch");
        Person saraswati = save("Saraswati Rao", Gender.FEMALE, 1916, 1995, "Ancestral matriarch");
        link(narayana, saraswati, RelationType.SPOUSE_OF);

        // Generation 1: Siblings
        Person raghav = save("Raghavendra Rao", Gender.MALE, 1938, 2016, "Patriarch & civil engineer");
        Person lakshmi = save("Lakshmi Rao", Gender.FEMALE, 1942, 2020, "Matriarch & classical musician");
        link(narayana, raghav, RelationType.PARENT_OF);
        link(saraswati, raghav, RelationType.PARENT_OF);
        link(raghav, lakshmi, RelationType.SPOUSE_OF);

        Person devaki = save("Devaki Devi", Gender.FEMALE, 1941, 2018, "Raghavendra's sister");
        link(narayana, devaki, RelationType.PARENT_OF);
        link(saraswati, devaki, RelationType.PARENT_OF);

        // Generation 2: Children + spouses + in-law
        Person vikram = save("Vikram Rao", Gender.MALE, 1964, null, "Eldest son, architect");
        Person ananya = save("Ananya Menon", Gender.FEMALE, 1967, null, "Pediatrician");
        link(raghav, vikram, RelationType.PARENT_OF);
        link(lakshmi, vikram, RelationType.PARENT_OF);
        link(vikram, ananya, RelationType.SPOUSE_OF);

        Person kavita = save("Kavita Rao", Gender.FEMALE, 1968, null, "Botanist");
        Person suresh = save("Suresh Iyer", Gender.MALE, 1965, null, "Professor");
        link(raghav, kavita, RelationType.PARENT_OF);
        link(lakshmi, kavita, RelationType.PARENT_OF);
        link(kavita, suresh, RelationType.SPOUSE_OF);

        Person arjun = save("Arjun Rao", Gender.MALE, 1972, null, "Youngest son, documentary filmmaker");
        link(raghav, arjun, RelationType.PARENT_OF);
        link(lakshmi, arjun, RelationType.PARENT_OF);

        Person karthik = save("Karthik Menon", Gender.MALE, 1970, null, "Ananya's brother (marine biologist)");
        link(ananya, karthik, RelationType.SIBLING_OF);

        Person prakash = save("Prakash Rao", Gender.MALE, 1966, null, "Devaki's son (1st cousin to Vikram & Kavita)");
        link(devaki, prakash, RelationType.PARENT_OF);

        // Generation 3: Cousins
        Person aarav = save("Aarav Rao", Gender.MALE, 1994, null, "Software architect");
        Person diya = save("Diya Kapoor", Gender.FEMALE, 1995, null, "UX designer");
        link(vikram, aarav, RelationType.PARENT_OF);
        link(ananya, aarav, RelationType.PARENT_OF);
        link(aarav, diya, RelationType.SPOUSE_OF);

        Person meera = save("Meera Rao", Gender.FEMALE, 1997, null, "Data scientist");
        link(vikram, meera, RelationType.PARENT_OF);
        link(ananya, meera, RelationType.PARENT_OF);

        Person rohan = save("Rohan Iyer", Gender.MALE, 1993, null, "1st cousin to Aarav & Meera");
        Person tara = save("Tara Nair", Gender.FEMALE, 1995, null, "Astrophysicist");
        link(kavita, rohan, RelationType.PARENT_OF);
        link(suresh, rohan, RelationType.PARENT_OF);
        link(rohan, tara, RelationType.SPOUSE_OF);

        Person neha = save("Neha Iyer", Gender.FEMALE, 1998, null, "Journalist");
        link(kavita, neha, RelationType.PARENT_OF);
        link(suresh, neha, RelationType.PARENT_OF);

        Person isha = save("Isha Rao", Gender.FEMALE, 1996, null, "Prakash's daughter (2nd cousin to Aarav & Rohan)");
        link(prakash, isha, RelationType.PARENT_OF);

        // Generation 4: Next generation
        Person kabir = save("Kabir Rao", Gender.MALE, 2022, null, "Aarav & Diya's son");
        link(aarav, kabir, RelationType.PARENT_OF);
        link(diya, kabir, RelationType.PARENT_OF);

        Person zoya = save("Zoya Iyer", Gender.FEMALE, 2020, null, "Rohan & Tara's daughter (2nd cousin to Kabir)");
        link(rohan, zoya, RelationType.PARENT_OF);
        link(tara, zoya, RelationType.PARENT_OF);

        Person advait = save("Advait Rao", Gender.MALE, 2023, null, "Isha's son (2nd cousin once removed to Aarav; 3rd cousin to Kabir)");
        link(isha, advait, RelationType.PARENT_OF);
    }

    private Person save(String name, Gender gender, Integer birthYear, Integer deathYear, String notes) {
        return personRepository.save(new Person(name, gender, birthYear, deathYear, notes));
    }

    private void link(Person source, Person target, RelationType type) {
        edgeRepository.save(new RelationshipEdge(source, target, type));
    }
}
